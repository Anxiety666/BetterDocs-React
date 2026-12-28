import { explainDiscordRefusal } from './explain';
import type { PrismaClient } from '@robrun/db';
import { computeChannelPermissions, type PermissionContext } from '../announcements/discord-permissions';
import { DiscordApiError, DiscordUnavailableError, type DiscordClient } from '../discord/client';
import type { DiscordGuildChannel, DiscordRoleData } from '../discord/types';
import type { GuildEmoji } from './compose';
import { DP, has } from './perms';

export interface CenterDeps {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  now: () => Date;
  /** Adresse publique du site (https) : sert aux boutons de l'atelier SMART. */
  siteUrl?: string;
}

export interface CenterActor {
  userId: string;
  discordId: string;
  username: string;
  ip?: string | null;
}

export interface CenterFailure {
  ok: false;
  status: number;
  code: string;
  message: string;
  extra?: Record<string, unknown>;
}
export const failure = (status: number, code: string, message: string, extra?: Record<string, unknown>): CenterFailure => ({
  ok: false,
  status,
  code,
  message,
  ...(extra ? { extra } : {}),
});

/** Traduit une erreur Discord en refus explicite (jamais de message brut de l'API vers le navigateur). */
export function discordFailure(error: unknown): CenterFailure {
  if (error instanceof DiscordApiError) {
    const discordCode = error.discordCode ?? null;
    const explain = explainDiscordRefusal(error.status, discordCode);
    const extra = { discordCode, explain };
    if (error.status === 401) return failure(502, 'jeton_bot_refuse', 'Discord refuse le jeton du bot : vérifiez la configuration.', extra);
    if (error.status === 403)
      return failure(403, 'bot_sans_droit', 'Discord refuse l’action au bot dans ce salon (droit manquant ou accès retiré).', extra);
    if (error.status === 404) return failure(404, 'introuvable', 'Le salon ou le message n’existe plus sur Discord.', extra);
    if (error.status === 400)
      return failure(422, 'refuse_par_discord', 'Discord a refusé le message (contenu invalide).', {
        ...extra,
        fields: error.details.slice(0, 5),
      });
    return failure(502, 'erreur_discord', `Discord a répondu ${error.status}.`, extra);
  }
  if (error instanceof DiscordUnavailableError)
    return failure(503, 'discord_indisponible', 'Discord est injoignable ou limite le débit : réessayez dans un instant.', {
      explain: explainDiscordRefusal(503, null),
    });
  throw error;
}

/** Code court stocké dans le journal d'envoi (jamais de texte brut de Discord). */
export function failureCode(error: unknown): string {
  try {
    return discordFailure(error).code;
  } catch {
    return 'erreur_interne';
  }
}

// ---------------------------------------------------------------------------------------------------------------- réglages

export interface CenterSettings {
  readEnabled: boolean;
  sendEnabled: boolean;
  blockedChannelIds: string[];
  updatedAt: Date | null;
}

export async function getCenterSettings(prisma: Pick<PrismaClient, 'discordCenterSettings'>): Promise<CenterSettings> {
  const row = await prisma.discordCenterSettings.findUnique({ where: { id: 'center' } });
  return row
    ? { readEnabled: row.readEnabled, sendEnabled: row.sendEnabled, blockedChannelIds: row.blockedChannelIds, updatedAt: row.updatedAt }
    : { readEnabled: false, sendEnabled: false, blockedChannelIds: [], updatedAt: null };
}

// ---------------------------------------------------------------------------------------------------------------- instantané du serveur

export interface GuildSnapshot {
  at: number;
  channels: DiscordGuildChannel[];
  threads: DiscordGuildChannel[];
  roles: DiscordRoleData[];
  botId: string;
  botRoleIds: string[];
  emojis: GuildEmoji[];
  /** Propriétaire du serveur (tous les droits sur Discord, même sans rôle Administrateur) ; `null` si inconnu. */
  ownerId: string | null;
}

const cache = new WeakMap<DiscordClient, GuildSnapshot>();
export const SNAPSHOT_TTL_MS = 5_000;

/**
 * Salons, fils, rôles, rôles du bot et émojis. Un instantané de moins de 5 s est partagé entre requêtes simultanées (l'interrogation
 * en direct reste la règle : toute écriture le contourne avec `fresh`). Les rôles de l'ADMINISTRATEUR ne sont jamais mis en cache.
 */
export async function loadSnapshot(deps: CenterDeps, opts: { fresh?: boolean } = {}): Promise<GuildSnapshot> {
  const hit = cache.get(deps.discord);
  if (!opts.fresh && hit && deps.now().getTime() - hit.at < SNAPSHOT_TTL_MS) return hit;
  const [channels, threads, roles, bot, emojis, info] = await Promise.all([
    deps.discord.listGuildChannelsAll(deps.guildId),
    deps.discord.listActiveThreads(deps.guildId),
    deps.discord.getGuildRoles(deps.guildId),
    deps.discord.getBotUser(),
    deps.discord.listGuildEmojis(deps.guildId),
    deps.discord.getGuildInfo(deps.guildId),
  ]);
  if (!bot) throw new DiscordApiError(401, undefined, 'Jeton de bot refusé', 'GET /users/@me');
  const member = await deps.discord.getGuildMember(deps.guildId, bot.id);
  const snap: GuildSnapshot = {
    at: deps.now().getTime(),
    channels,
    threads,
    roles,
    botId: bot.id,
    botRoleIds: member?.roles ?? [],
    emojis,
    ownerId: info?.ownerId ?? null,
  };
  cache.set(deps.discord, snap);
  return snap;
}

export function invalidateSnapshot(discord: DiscordClient): void {
  cache.delete(discord);
}

// ---------------------------------------------------------------------------------------------------------------- vues de salons

export type CenterChannelKind = 'category' | 'text' | 'announcement' | 'forum' | 'thread';

export interface ChannelAccess {
  /** Droits effectifs du bot dans ce salon. */
  bot: {
    read: boolean;
    send: boolean;
    attach: boolean;
    embed: boolean;
    mentionEveryone: boolean;
    react: boolean;
    pin: boolean;
    manage: boolean;
  };
  /** Droits effectifs de l'administrateur connecté sur Discord. */
  you: {
    view: boolean;
    send: boolean;
    react: boolean;
    pin: boolean;
    manage: boolean;
    attach: boolean;
    embed: boolean;
    poll: boolean;
    mentionEveryone: boolean;
  };
}

export interface ChannelView {
  id: string;
  name: string;
  kind: CenterChannelKind;
  parentId: string | null;
  position: number;
  topic: string | null;
  /** Dernier message du salon selon Discord (sert aux indicateurs « non lu », jamais à stocker). */
  lastMessageId: string | null;
  nsfw: boolean;
  slowmode: number;
  archived: boolean;
  locked: boolean;
  blocked: boolean;
  /** Sans message lisible (catégorie, forum). */
  container: boolean;
  access: ChannelAccess;
}

const KIND: Record<number, CenterChannelKind> = {
  0: 'text',
  4: 'category',
  5: 'announcement',
  15: 'forum',
  10: 'thread',
  11: 'thread',
  12: 'thread',
};

export interface ViewerContext {
  snapshot: GuildSnapshot;
  settings: CenterSettings;
  actorRoleIds: string[];
  permCtx: PermissionContext;
}

function viewOf(channel: DiscordGuildChannel, v: ViewerContext, actorId: string): ChannelView {
  const kind = KIND[channel.type] ?? 'text';
  const isThread = kind === 'thread';
  const parent = isThread ? v.snapshot.channels.find((c) => c.id === channel.parentId) : undefined;
  const permChannel = isThread ? parent : channel;
  const bot = permChannel
    ? computeChannelPermissions(v.permCtx, permChannel, { id: v.snapshot.botId, roleIds: v.snapshot.botRoleIds })
    : 0n;
  const you = permChannel ? computeChannelPermissions(v.permCtx, permChannel, { id: actorId, roleIds: v.actorRoleIds }) : 0n;
  // Fil privé (12) : accessible seulement à qui gère les fils (aucun contournement : le bot ne voit que ceux dont il est membre).
  const privateThread = channel.type === 12;
  const sendBit = isThread ? DP.SEND_MESSAGES_IN_THREADS : DP.SEND_MESSAGES;
  const readable = kind === 'text' || kind === 'announcement' || kind === 'thread';
  const youView = has(you, DP.VIEW_CHANNEL) && (!privateThread || has(you, DP.MANAGE_THREADS));
  const threadOpen = !isThread || (!channel.archived && !channel.locked);
  return {
    id: channel.id,
    name: channel.name,
    kind,
    parentId: channel.parentId,
    position: channel.position,
    topic: channel.topic,
    lastMessageId: channel.lastMessageId,
    nsfw: channel.nsfw,
    slowmode: channel.slowmode,
    archived: channel.archived === true,
    locked: channel.locked === true,
    blocked: v.settings.blockedChannelIds.includes(channel.id) || (parent ? v.settings.blockedChannelIds.includes(parent.id) : false),
    container: !readable,
    access: {
      bot: {
        read: readable && has(bot, DP.VIEW_CHANNEL) && has(bot, DP.READ_MESSAGE_HISTORY),
        send: readable && threadOpen && has(bot, DP.VIEW_CHANNEL) && has(bot, sendBit),
        attach: has(bot, DP.ATTACH_FILES),
        embed: has(bot, DP.EMBED_LINKS),
        mentionEveryone: has(bot, DP.MENTION_EVERYONE),
        react: readable && has(bot, DP.ADD_REACTIONS),
        pin: readable && has(bot, DP.PIN_MESSAGES),
        manage: readable && has(bot, DP.MANAGE_MESSAGES),
      },
      you: {
        view: youView,
        send: readable && threadOpen && youView && has(you, sendBit),
        react: readable && youView && has(you, DP.ADD_REACTIONS),
        pin: readable && youView && has(you, DP.PIN_MESSAGES),
        manage: readable && youView && has(you, DP.MANAGE_MESSAGES),
        attach: readable && youView && has(you, DP.ATTACH_FILES),
        embed: readable && youView && has(you, DP.EMBED_LINKS),
        poll: readable && youView && has(you, DP.CREATE_POLLS),
        mentionEveryone: readable && youView && has(you, DP.MENTION_EVERYONE),
      },
    },
  };
}

/** Rôles Discord de l'administrateur, relus EN DIRECT. `null` : il n'est pas membre du serveur. */
export async function loadActorRoles(deps: CenterDeps, discordId: string): Promise<string[] | null> {
  const m = await deps.discord.getGuildMember(deps.guildId, discordId);
  return m ? m.roles : null;
}

export async function buildViewer(
  deps: CenterDeps,
  actor: CenterActor,
  opts: { fresh?: boolean } = {},
): Promise<ViewerContext | CenterFailure> {
  const [snapshot, settings, roles] = await Promise.all([
    loadSnapshot(deps, opts),
    getCenterSettings(deps.prisma),
    loadActorRoles(deps, actor.discordId),
  ]);
  if (!roles) return failure(403, 'membre_absent', 'Votre compte n’est pas membre du serveur Discord configuré : le module reste fermé.');
  return { snapshot, settings, actorRoleIds: roles, permCtx: { guildId: deps.guildId, roles: snapshot.roles, ownerId: snapshot.ownerId } };
}

/** Salons et fils que l'administrateur a le droit de voir sur Discord (catégories incluses si un enfant est visible). */
export function visibleChannels(v: ViewerContext, actorId: string): ChannelView[] {
  const all = [...v.snapshot.channels, ...v.snapshot.threads].map((c) => viewOf(c, v, actorId));
  const visibleIds = new Set(all.filter((c) => c.kind !== 'category' && c.access.you.view).map((c) => c.id));
  const parentsOfVisible = new Set(all.filter((c) => visibleIds.has(c.id) && c.parentId).map((c) => c.parentId!));
  return all
    .filter((c) => (c.kind === 'category' ? parentsOfVisible.has(c.id) || c.access.you.view : visibleIds.has(c.id)))
    .sort((a, b) => a.position - b.position);
}

/** `interact` : réagir, épingler, modérer un message existant (écriture activée, sans exiger le droit d'écrire un message). */
export type Need = 'read' | 'send' | 'attach' | 'interact';

export type Target = { ok: true; channel: ChannelView; viewer: ViewerContext } | CenterFailure;

/**
 * Autorisation d'un salon, à CHAQUE requête : module activé, salon du serveur configuré (jamais un message privé), visible par
 * l'administrateur sur Discord, non exclu, droits du bot ET de l'administrateur suffisants pour l'action.
 */
export async function resolveTarget(
  deps: CenterDeps,
  actor: CenterActor,
  channelId: string,
  need: Need,
  opts: { fresh?: boolean } = {},
): Promise<Target> {
  const viewer = await buildViewer(deps, actor, opts);
  if ('ok' in viewer) return viewer;
  return authorizeWithViewer(viewer, actor, channelId, need);
}

/** Même contrôle que `resolveTarget`, sur un contexte déjà construit (aucun appel Discord) : sert aussi à autoriser chaque diffusion temps réel. */
export function authorizeWithViewer(viewer: ViewerContext, actor: CenterActor, channelId: string, need: Need): Target {
  const enabled = need === 'read' ? viewer.settings.readEnabled : viewer.settings.sendEnabled && viewer.settings.readEnabled;
  if (!enabled)
    return failure(
      409,
      'module_desactive',
      need === 'read' ? 'La lecture des salons est désactivée.' : 'L’envoi de messages est désactivé.',
    );
  const raw = [...viewer.snapshot.channels, ...viewer.snapshot.threads].find((c) => c.id === channelId);
  if (!raw) return failure(404, 'salon_introuvable', 'Salon introuvable sur le serveur configuré.');
  const channel = viewOf(raw, viewer, actor.discordId);
  if (!channel.access.you.view) return failure(404, 'salon_introuvable', 'Salon introuvable sur le serveur configuré.');
  if (channel.blocked) return failure(403, 'salon_exclu', 'Ce salon est exclu du DISCORD CONTROL CENTER.');
  if (channel.container)
    return failure(422, 'salon_non_pris_en_charge', 'Ce type de salon ne contient pas de messages (catégorie ou forum).');
  if (!channel.access.bot.read)
    return failure(403, 'bot_sans_droit', 'Le bot ne peut pas lire ce salon (droits « Voir le salon » et « Lire l’historique »).', {
      missing: ['view_channel', 'read_message_history'],
    });
  if (need !== 'read' && need !== 'interact') {
    if (!channel.access.bot.send)
      return failure(403, 'bot_sans_droit', 'Le bot ne peut pas écrire dans ce salon.', { missing: ['send_messages'] });
    if (!channel.access.you.send)
      return failure(
        403,
        'droit_discord_manquant',
        'Vous n’avez pas le droit d’écrire dans ce salon sur Discord : le bot ne l’écrira pas à votre place.',
      );
    if (need === 'attach' && !channel.access.bot.attach)
      return failure(403, 'bot_sans_droit', 'Le bot ne peut pas joindre de fichiers dans ce salon.', { missing: ['attach_files'] });
    if (need === 'attach' && !channel.access.you.attach)
      return failure(
        403,
        'droit_discord_manquant',
        'Vous n’avez pas le droit de joindre des fichiers dans ce salon sur Discord : le bot ne le fera pas à votre place.',
      );
  }
  return { ok: true, channel, viewer };
}
