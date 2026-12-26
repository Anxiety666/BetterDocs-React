import type { Prisma } from '@robrun/db';
import { applyWorkshopVisuals, parseWorkshop, workshopVariables } from '../automation/workshop';
import { writeAudit } from '../audit';
import { discordNonce } from '../discord/message-limits';
import { jumpUrl } from '../discord/message-data';
import { avatarUrl } from '../discord/snowflake';
import { isSnowflake } from '../discord/snowflake';
import type { DiscordMessageBody, DiscordMessageData } from '../discord/types';
import { validateAttachments, type CleanFile, type RawFile } from './attachments';
import {
  buildCenterMessage,
  COLLECTIVE_CONFIRMATION,
  composeSchema,
  pollBody,
  pollSchema,
  type ComposeInput,
  type PollInput,
} from './compose';
import { getCenterPrefs, type CenterPrefs } from './prefs';
import { gatewayLive } from './realtime';
import {
  buildViewer,
  discordFailure,
  failure,
  failureCode,
  getCenterSettings,
  resolveTarget,
  visibleChannels,
  type CenterActor,
  type CenterDeps,
  type CenterFailure,
  type ChannelView,
} from './context';

export type Result<T> = ({ ok: true } & T) | CenterFailure;

const actorAudit = (a: CenterActor) => ({ actorDiscordId: a.discordId, actorName: a.username, ip: a.ip ?? null });

/** Garde commune : toute erreur Discord devient un refus explicite. */
async function guarded<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn();
  } catch (e) {
    return discordFailure(e);
  }
}

// ---------------------------------------------------------------------------------------------------------------- aperçu général

export interface IntentState {
  messageContent: 'enabled' | 'limited' | 'missing' | 'unknown';
}

export async function intentState(deps: CenterDeps): Promise<IntentState> {
  try {
    const app = await deps.discord.getBotApplication();
    if (!app) return { messageContent: 'unknown' };
    return { messageContent: app.flags & (1 << 18) ? 'enabled' : app.flags & (1 << 19) ? 'limited' : 'missing' };
  } catch {
    return { messageContent: 'unknown' };
  }
}

export interface CenterOverview {
  disabled: boolean;
  guild: { id: string; name: string | null };
  settings: Awaited<ReturnType<typeof getCenterSettings>>;
  intents: IntentState;
  channels: ChannelView[];
  roles: { id: string; name: string; color: number; mentionable: boolean }[];
  emojis: { id: string; name: string; animated: boolean }[];
  botId: string | null;
  syncedAt: string;
  /** Favoris et lecture de CET administrateur ; état de la passerelle temps réel. */
  prefs: CenterPrefs;
  realtime: { live: boolean };
}

/** Organisation du serveur visible par l'administrateur (aucun message n'est lu ici). */
export function centerOverview(deps: CenterDeps, actor: CenterActor): Promise<Result<{ overview: CenterOverview }>> {
  return guarded(async () => {
    const settings = await getCenterSettings(deps.prisma);
    const base = {
      guild: { id: deps.guildId, name: null as string | null },
      settings,
      intents: { messageContent: 'unknown' } as IntentState,
      channels: [] as ChannelView[],
      roles: [],
      emojis: [],
      botId: null,
      syncedAt: deps.now().toISOString(),
      prefs: { favorites: [], lastRead: {} } as CenterPrefs,
      realtime: { live: false },
    };
    if (!settings.readEnabled) return { ok: true, overview: { disabled: true, ...base } };
    const viewer = await buildViewer(deps, actor, { fresh: true });
    if ('ok' in viewer) return viewer;
    const [info, intents, prefs, live] = await Promise.all([
      deps.discord.getGuildInfo(deps.guildId),
      intentState(deps),
      getCenterPrefs(deps.prisma, actor.userId),
      gatewayLive(deps.prisma, deps.now()),
    ]);
    const channels = visibleChannels(viewer, actor.discordId);
    return {
      ok: true,
      overview: {
        disabled: false,
        guild: { id: deps.guildId, name: info?.name ?? null },
        settings,
        intents,
        channels,
        roles: viewer.snapshot.roles
          .filter((r) => r.id !== deps.guildId && !r.managed)
          .sort((a, b) => b.position - a.position)
          .slice(0, 100)
          .map((r) => ({ id: r.id, name: r.name, color: r.color, mentionable: Boolean(r.mentionable) })),
        emojis: viewer.snapshot.emojis
          .filter((e) => e.available && e.roles.length === 0)
          .map(({ id, name, animated }) => ({ id, name, animated })),
        botId: viewer.snapshot.botId,
        syncedAt: deps.now().toISOString(),
        prefs,
        realtime: { live },
      },
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------- lecture

export interface ReadMessage extends DiscordMessageData {
  jump: string;
  avatarUrl: string;
}

export interface ReadPage {
  channel: ChannelView;
  /** Du plus ancien au plus récent. */
  messages: ReadMessage[];
  /** Il reste probablement des messages plus anciens (pagination à la demande). */
  hasMore: boolean;
  contentHidden: boolean;
  fetchedAt: string;
}

/** Messages d'un salon, à la demande (jamais copiés ni stockés) : `before` = plus anciens, `after` = nouveaux (suivi en direct). */
export function readMessages(
  deps: CenterDeps,
  actor: CenterActor,
  channelId: string,
  opts: { before?: string; after?: string; limit?: number; silent?: boolean } = {},
): Promise<Result<{ page: ReadPage }>> {
  return guarded(async () => {
    if (!isSnowflake(channelId) || (opts.before && !isSnowflake(opts.before)) || (opts.after && !isSnowflake(opts.after)))
      return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
    const t = await resolveTarget(deps, actor, channelId, 'read');
    if (!t.ok) return t;
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const raw = await deps.discord.listChannelMessages(channelId, {
      limit,
      ...(opts.before ? { before: opts.before } : {}),
      ...(opts.after ? { after: opts.after } : {}),
    });
    // L'API renvoie du plus récent au plus ancien pour `before` et sans tri garanti pour `after` : tri par identifiant.
    const sorted = [...raw].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    if (!opts.before && !opts.after && !opts.silent)
      await writeAudit(deps.prisma, {
        category: 'SYSTEM',
        action: 'discord_center.channel_opened',
        ...actorAudit(actor),
        targetType: 'discord_channel',
        targetId: channelId,
      });
    const others = sorted.filter((m) => !m.author.bot && m.type === 0);
    const empty = others.filter((m) => !m.content && m.attachments.length === 0 && m.embeds.length === 0).length;
    const contentHidden = empty >= 3 && empty / others.length >= 0.75;
    return {
      ok: true,
      page: {
        channel: t.channel,
        messages: sorted.map((m) => ({
          ...m,
          jump: jumpUrl(deps.guildId, channelId, m.id),
          avatarUrl: avatarUrl(m.author.id, m.author.avatar, 64),
        })),
        hasMore: !opts.after && raw.length >= limit,
        contentHidden,
        fetchedAt: deps.now().toISOString(),
      },
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------- envoi

export interface SendInput {
  channelId: string;
  compose: ComposeInput;
  files: RawFile[];
  /** Sondage Discord natif (droit `discord.polls.create` vérifié par l'appelant). */
  poll?: PollInput | null;
  idempotencyKey: string;
  confirm: { collective?: string | null; sensitive?: boolean };
  /** Aperçu seulement : valide et décrit, n'envoie rien et n'écrit rien. */
  dryRun?: boolean;
}

const KEY = /^[A-Za-z0-9_-]{16,64}$/;

export interface SendOutcome {
  entryId: string;
  status: 'SENT' | 'PENDING' | 'FAILED';
  messageId: string | null;
  replay: boolean;
  jump: string | null;
}

export interface Preview {
  body: DiscordMessageBody;
  issues: string[];
  needsCollectiveConfirmation: string[];
  needsSensitiveConfirmation: string[];
  attachments: { name: string; type: string; size: number }[];
  channel: ChannelView;
}

async function workshopApply(
  deps: CenterDeps,
  body: DiscordMessageBody,
  templateId: string | null,
  issues: string[],
): Promise<DiscordMessageBody | CenterFailure> {
  if (!templateId) return body;
  const row = await deps.prisma.automationWorkshopTemplate.findUnique({ where: { id: templateId } });
  if (!row) return failure(404, 'modele_introuvable', 'Modèle de l’atelier SMART introuvable.');
  const parsed = parseWorkshop(row.workshop);
  if (!parsed.ok) return failure(422, 'modele_invalide', 'Le modèle de l’atelier SMART est invalide.');
  if (body.embeds.length === 0) return failure(422, 'embed_requis', 'L’atelier SMART s’applique à un embed : ajoutez-en un.');
  const w = parsed.workshop;
  let out = applyWorkshopVisuals(body, w, deps.siteUrl);
  if (workshopVariables(w).length > 0)
    issues.push('Le modèle contient des variables d’automatisation : ses champs et sa clôture ne sont pas appliqués à un message manuel.');
  else {
    const [first, ...rest] = out.embeds as Record<string, unknown>[];
    const embed = { ...first } as Record<string, unknown>;
    const fields = [...(Array.isArray(embed.fields) ? (embed.fields as unknown[]) : []), ...w.fields].slice(0, 25);
    if (fields.length) embed.fields = fields;
    if (w.closing)
      embed.description = `${typeof embed.description === 'string' ? `${embed.description}\n\n` : ''}${w.closing}`.slice(0, 4096);
    out = { ...out, embeds: [embed, ...rest] };
  }
  if (!deps.siteUrl?.startsWith('https://') && (w.banner || w.thumbnail || w.buttons.length))
    issues.push('Bannière, vignette et boutons de l’atelier ne s’affichent que si l’adresse publique du site est en https.');
  return out;
}

/** Contrôles communs de l'aperçu et de l'envoi : droits, contenu, mentions, confirmations requises. */
export function previewMessage(
  deps: CenterDeps,
  actor: CenterActor,
  input: Omit<SendInput, 'idempotencyKey' | 'confirm'>,
): Promise<Result<{ preview: Preview }>> {
  return guarded(async () => {
    const parsed = composeSchema.safeParse(input.compose);
    if (!parsed.success)
      return failure(422, 'message_invalide', 'Message invalide.', {
        fields: parsed.error.issues.slice(0, 5).map((i) => i.path.join('.')),
      });
    const att = validateAttachments(input.files);
    if (!att.ok) return failure(422, att.code, att.message);
    const poll = input.poll ? pollSchema.safeParse(input.poll) : null;
    if (poll && !poll.success) return failure(422, 'sondage_invalide', 'Sondage invalide (question, 2 à 10 réponses, durée 1 à 768 h).');
    if (poll && input.compose.replyToId) return failure(422, 'sondage_sans_reponse', 'Un sondage ne peut pas être une réponse citée.');
    if (poll && att.files.length > 0) return failure(422, 'sondage_sans_fichier', 'Un sondage ne peut pas porter de pièce jointe.');
    const t = await resolveTarget(deps, actor, input.channelId, att.files.length ? 'attach' : 'send', { fresh: true });
    if (!t.ok) return t;
    const { snapshot } = t.viewer;
    const built = buildCenterMessage(parsed.data, {
      guildId: deps.guildId,
      roles: snapshot.roles,
      botRoleIds: snapshot.botRoleIds,
      botPerms: t.channel.access.bot.mentionEveryone ? (1n << 17n) | (1n << 18n) : 0n,
      emojis: snapshot.emojis,
    });
    if (!built.ok) return failure(422, built.code, built.message);
    {
      // Droits Discord de l'administrateur : le bot n'écrit jamais ce que l'administrateur n'aurait pas le droit d'écrire.
      const you = t.channel.access.you;
      const needsEveryone =
        parsed.data.everyone || parsed.data.roleIds.some((id) => snapshot.roles.find((r) => r.id === id)?.mentionable === false);
      if (needsEveryone && !you.mentionEveryone)
        return failure(
          403,
          'droit_discord_manquant',
          'Vous n’avez pas le droit « Mentionner @everyone, @here et tous les rôles » dans ce salon sur Discord.',
        );
      if (poll && !you.poll)
        return failure(403, 'droit_discord_manquant', 'Vous n’avez pas le droit de créer des sondages dans ce salon sur Discord.');
      if (built.body.embeds.length > 0 && !you.embed)
        return failure(403, 'droit_discord_manquant', 'Vous n’avez pas le droit d’intégrer des liens dans ce salon sur Discord.');
    }
    if (!built.hasContent && att.files.length === 0 && !poll) return failure(422, 'message_vide', 'Le message est vide.');
    if (built.body.embeds.length > 0 && !t.channel.access.bot.embed)
      return failure(403, 'bot_sans_droit', 'Le bot ne peut pas intégrer de liens ni d’embeds dans ce salon.', {
        missing: ['embed_links'],
      });
    if (parsed.data.replyToId) {
      const ref = await deps.discord.getChannelMessage(input.channelId, parsed.data.replyToId);
      if (!ref) return failure(404, 'message_cite_introuvable', 'Le message auquel vous répondez n’existe plus.');
    }
    const issues = [...built.issues];
    const withWorkshop = await workshopApply(deps, built.body, parsed.data.workshopTemplateId, issues);
    if ('ok' in withWorkshop) return withWorkshop;
    const sensitive: string[] = [];
    if (t.channel.kind === 'announcement') sensitive.push('Salon d’annonces : le message peut être diffusé à d’autres serveurs.');
    return {
      ok: true,
      preview: {
        body: poll?.success ? { ...withWorkshop, poll: pollBody(poll.data) } : withWorkshop,
        issues,
        needsCollectiveConfirmation: built.collective,
        needsSensitiveConfirmation: sensitive,
        attachments: att.files.map((f) => ({ name: f.name, type: f.type, size: f.data.length })),
        channel: t.channel,
      },
    };
  });
}

const PENDING_STALE_MS = 30_000;

/** Envoie un message (ou une réponse) sous l'identité du bot. Idempotent, journalisé, jamais de mention collective non confirmée. */
export function sendMessage(deps: CenterDeps, actor: CenterActor, input: SendInput): Promise<Result<{ outcome: SendOutcome }>> {
  return guarded(async () => {
    if (!KEY.test(input.idempotencyKey)) return failure(422, 'cle_invalide', 'Clé d’idempotence de 16 à 64 caractères requise.');
    const p = await previewMessage(deps, actor, input);
    if (!p.ok) return p;
    const { preview } = p;
    if (preview.needsCollectiveConfirmation.length > 0 && input.confirm.collective !== COLLECTIVE_CONFIRMATION)
      return failure(
        422,
        'confirmation_mention_collective',
        `Mention collective : recopiez « ${COLLECTIVE_CONFIRMATION} » pour confirmer.`,
        { mentions: preview.needsCollectiveConfirmation },
      );
    if (preview.needsSensitiveConfirmation.length > 0 && input.confirm.sensitive !== true)
      return failure(422, 'confirmation_requise', 'Confirmation explicite requise pour ce salon.', {
        reasons: preview.needsSensitiveConfirmation,
      });
    const action = input.poll ? 'POLL' : input.compose.replyToId ? 'REPLY' : 'SEND';
    const att = validateAttachments(input.files) as { ok: true; files: CleanFile[] };
    const now = deps.now();

    // Idempotence : même clé = même envoi (jamais de doublon après un double clic ou une relance).
    const existing = await deps.prisma.discordCenterMessage.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) {
      if (existing.actorUserId !== actor.userId || existing.channelId !== input.channelId || existing.action !== action)
        return failure(409, 'cle_reutilisee', 'Cette clé d’idempotence est déjà utilisée pour un autre envoi.');
      if (existing.status === 'SENT')
        return {
          ok: true,
          outcome: {
            entryId: existing.id,
            status: 'SENT',
            messageId: existing.messageId,
            replay: true,
            jump: existing.messageId ? jumpUrl(deps.guildId, input.channelId, existing.messageId) : null,
          },
        };
      if (existing.status === 'PENDING' && now.getTime() - existing.updatedAt.getTime() < PENDING_STALE_MS)
        return failure(409, 'envoi_en_cours', 'Cet envoi est déjà en cours.');
    }
    // Anti-spam par salon et par administrateur : comptage ET création sous verrous advisory (pas de dépassement concurrent).
    const limit: { failure: CenterFailure | null } = { failure: null };
    const row =
      existing ??
      (await deps.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'dcc-send-actor:' + actor.userId}))`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'dcc-send-channel:' + input.channelId}))`;
        const dup = await tx.discordCenterMessage.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
        if (dup) return dup;
        const since1 = new Date(now.getTime() - 60_000);
        const since5 = new Date(now.getTime() - 300_000);
        const [inChannel, byActor] = await Promise.all([
          tx.discordCenterMessage.count({
            where: { channelId: input.channelId, action: { in: ['SEND', 'REPLY', 'POLL'] }, createdAt: { gt: since1 } },
          }),
          tx.discordCenterMessage.count({
            where: { actorUserId: actor.userId, action: { in: ['SEND', 'REPLY', 'POLL'] }, createdAt: { gt: since5 } },
          }),
        ]);
        if (inChannel >= 10) {
          limit.failure = failure(429, 'trop_de_messages_salon', 'Trop de messages envoyés dans ce salon en une minute.');
          return null;
        }
        if (byActor >= 30) {
          limit.failure = failure(429, 'trop_de_messages', 'Trop de messages envoyés en 5 minutes.');
          return null;
        }
        const created = await tx.discordCenterMessage.create({
          data: {
            action,
            channelId: input.channelId,
            actorUserId: actor.userId,
            idempotencyKey: input.idempotencyKey,
            collectiveMention: preview.needsCollectiveConfirmation.length > 0,
            attachments: att.files.length,
          },
        });
        await writeAudit(tx, {
          category: 'SYSTEM',
          action: 'discord_center.message_requested',
          ...actorAudit(actor),
          targetType: 'discord_channel',
          targetId: input.channelId,
          details: {
            entryId: created.id,
            kind: action,
            attachments: att.files.length,
            collective: created.collectiveMention,
          },
        });
        return created;
      }));
    if (!row) return limit.failure ?? failure(500, 'erreur', 'Envoi impossible.');
    const nonce = discordNonce(`dcc:${row.id}`);
    try {
      const sent = att.files.length
        ? await deps.discord.createMessageWithFiles(input.channelId, preview.body, nonce, att.files)
        : await deps.discord.createMessage(input.channelId, preview.body, nonce);
      await deps.prisma.$transaction(async (tx) => {
        await tx.discordCenterMessage.update({
          where: { id: row.id },
          data: { status: 'SENT', messageId: sent.id, errorCode: null, updatedAt: deps.now() },
        });
        await writeAudit(tx, {
          category: 'SYSTEM',
          action: 'discord_center.message_sent',
          ...actorAudit(actor),
          targetType: 'discord_message',
          targetId: sent.id,
          details: { entryId: row.id, channelId: input.channelId, kind: action },
        });
      });
      return {
        ok: true,
        outcome: {
          entryId: row.id,
          status: 'SENT',
          messageId: sent.id,
          replay: false,
          jump: jumpUrl(deps.guildId, input.channelId, sent.id),
        },
      };
    } catch (e) {
      const code = failureCode(e);
      await deps.prisma.$transaction(async (tx) => {
        await tx.discordCenterMessage.update({ where: { id: row.id }, data: { status: 'FAILED', errorCode: code, updatedAt: deps.now() } });
        await writeAudit(tx, {
          category: 'SYSTEM',
          action: 'discord_center.message_failed',
          ...actorAudit(actor),
          targetType: 'discord_channel',
          targetId: input.channelId,
          details: { entryId: row.id, code },
        });
      });
      const f = discordFailure(e);
      return { ...f, extra: { ...(f.extra ?? {}), entryId: row.id, status: 'FAILED' } };
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------- modifier / supprimer

async function ownMessage(deps: CenterDeps, actor: CenterActor, channelId: string, messageId: string) {
  if (!isSnowflake(channelId) || !isSnowflake(messageId)) return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
  const t = await resolveTarget(deps, actor, channelId, 'send', { fresh: true });
  if (!t.ok) return t;
  const msg = await deps.discord.getChannelMessage(channelId, messageId);
  if (!msg) return failure(404, 'message_introuvable', 'Le message n’existe plus.');
  // Jamais le message d'un membre ni d'un autre bot : seuls ceux d'El Zobbot (auteur = le bot de ce serveur).
  if (msg.author.id !== t.viewer.snapshot.botId)
    return failure(403, 'pas_un_message_du_bot', 'Seuls les messages publiés par El Zobbot peuvent être modifiés ou supprimés.');
  return { ok: true as const, t, msg };
}

async function journal(deps: CenterDeps, actor: CenterActor, action: 'EDIT' | 'DELETE', channelId: string, messageId: string, key: string) {
  return deps.prisma.$transaction(async (tx) => {
    const row = await tx.discordCenterMessage.create({
      data: { action, channelId, messageId, actorUserId: actor.userId, idempotencyKey: key },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `discord_center.message_${action.toLowerCase()}_requested`,
      ...actorAudit(actor),
      targetType: 'discord_message',
      targetId: messageId,
      details: { entryId: row.id, channelId },
    });
    return row;
  });
}

async function finish(deps: CenterDeps, actor: CenterActor, rowId: string, action: string, messageId: string, error?: unknown) {
  const code = error === undefined ? null : failureCode(error);
  await deps.prisma.$transaction(async (tx) => {
    await tx.discordCenterMessage.update({
      where: { id: rowId },
      data: { status: code ? 'FAILED' : 'SENT', errorCode: code, updatedAt: deps.now() },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `discord_center.message_${action}_${code ? 'failed' : 'done'}`,
      ...actorAudit(actor),
      targetType: 'discord_message',
      targetId: messageId,
      details: { entryId: rowId, ...(code ? { code } : {}) },
    });
  });
}

export function editMessage(
  deps: CenterDeps,
  actor: CenterActor,
  input: { channelId: string; messageId: string; compose: ComposeInput; idempotencyKey: string },
): Promise<Result<{ outcome: SendOutcome }>> {
  return guarded(async () => {
    if (!KEY.test(input.idempotencyKey)) return failure(422, 'cle_invalide', 'Clé d’idempotence de 16 à 64 caractères requise.');
    const parsed = composeSchema.safeParse({ ...input.compose, replyToId: null });
    if (!parsed.success) return failure(422, 'message_invalide', 'Message invalide.');
    const own = await ownMessage(deps, actor, input.channelId, input.messageId);
    if (!own.ok) return own;
    const { snapshot } = own.t.viewer;
    const built = buildCenterMessage(parsed.data, {
      guildId: deps.guildId,
      roles: snapshot.roles,
      botRoleIds: snapshot.botRoleIds,
      botPerms: own.t.channel.access.bot.mentionEveryone ? (1n << 17n) | (1n << 18n) : 0n,
      emojis: snapshot.emojis,
    });
    if (!built.ok) return failure(422, built.code, built.message);
    if (!built.hasContent && own.msg.attachments.length === 0) return failure(422, 'message_vide', 'Le message est vide.');
    // Une modification ne notifie personne : pas de confirmation collective, mais `allowed_mentions` reste borné.
    const issues = [...built.issues];
    const withWorkshop = await workshopApply(deps, built.body, parsed.data.workshopTemplateId, issues);
    if ('ok' in withWorkshop) return withWorkshop;
    const { message_reference: _ref, ...rest } = withWorkshop;
    void _ref;
    const row = await journal(deps, actor, 'EDIT', input.channelId, input.messageId, input.idempotencyKey).catch(() => null);
    if (!row) return failure(409, 'cle_reutilisee', 'Cette clé d’idempotence est déjà utilisée.');
    try {
      const r = await deps.discord.editMessage(input.channelId, input.messageId, { ...rest, content: rest.content ?? '' });
      if (!r) throw new Error('gone');
      await finish(deps, actor, row.id, 'edit', input.messageId);
      return {
        ok: true,
        outcome: {
          entryId: row.id,
          status: 'SENT',
          messageId: input.messageId,
          replay: false,
          jump: jumpUrl(deps.guildId, input.channelId, input.messageId),
        },
      };
    } catch (e) {
      await finish(deps, actor, row.id, 'edit', input.messageId, e instanceof Error && e.message === 'gone' ? new Error('gone') : e);
      return e instanceof Error && e.message === 'gone'
        ? failure(404, 'message_introuvable', 'Le message n’existe plus.')
        : discordFailure(e);
    }
  });
}

export function deleteMessage(
  deps: CenterDeps,
  actor: CenterActor,
  input: { channelId: string; messageId: string; idempotencyKey: string; confirm: boolean },
): Promise<Result<{ outcome: SendOutcome }>> {
  return guarded(async () => {
    if (!KEY.test(input.idempotencyKey)) return failure(422, 'cle_invalide', 'Clé d’idempotence de 16 à 64 caractères requise.');
    if (input.confirm !== true) return failure(422, 'confirmation_requise', 'La suppression doit être confirmée.');
    const own = await ownMessage(deps, actor, input.channelId, input.messageId);
    if (!own.ok) return own;
    const row = await journal(deps, actor, 'DELETE', input.channelId, input.messageId, input.idempotencyKey).catch(() => null);
    if (!row) return failure(409, 'cle_reutilisee', 'Cette clé d’idempotence est déjà utilisée.');
    try {
      await deps.discord.deleteMessage(input.channelId, input.messageId);
      await finish(deps, actor, row.id, 'delete', input.messageId);
      return { ok: true, outcome: { entryId: row.id, status: 'SENT', messageId: input.messageId, replay: false, jump: null } };
    } catch (e) {
      await finish(deps, actor, row.id, 'delete', input.messageId, e);
      return discordFailure(e);
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------- brouillons et modèles

export interface DraftView {
  id: string;
  kind: 'DRAFT' | 'TEMPLATE';
  name: string;
  channelId: string | null;
  compose: ComposeInput;
  updatedAt: string;
}

const toDraft = (r: {
  id: string;
  kind: string;
  name: string;
  channelId: string | null;
  payload: unknown;
  updatedAt: Date;
}): DraftView | null => {
  const parsed = composeSchema.safeParse(r.payload);
  return parsed.success
    ? {
        id: r.id,
        kind: r.kind as 'DRAFT' | 'TEMPLATE',
        name: r.name,
        channelId: r.channelId,
        compose: parsed.data,
        updatedAt: r.updatedAt.toISOString(),
      }
    : null;
};

/** Brouillons = privés à leur auteur ; modèles = partagés en lecture, modifiables par leur seul auteur. */
export async function listDrafts(deps: Pick<CenterDeps, 'prisma'>, actor: CenterActor): Promise<DraftView[]> {
  const rows = await deps.prisma.discordCenterDraft.findMany({
    where: { OR: [{ kind: 'TEMPLATE' }, { createdBy: actor.userId }] },
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });
  return rows.map(toDraft).filter((d): d is DraftView => d !== null);
}

export async function saveDraft(
  deps: Pick<CenterDeps, 'prisma' | 'now'>,
  actor: CenterActor,
  input: { id?: string | null; kind: 'DRAFT' | 'TEMPLATE'; name: string; channelId: string | null; compose: unknown },
): Promise<Result<{ draft: DraftView }>> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) return failure(422, 'nom_invalide', 'Le nom doit contenir de 1 à 80 caractères.');
  if (input.channelId !== null && !isSnowflake(input.channelId)) return failure(422, 'identifiant_invalide', 'Salon invalide.');
  const parsed = composeSchema.safeParse(input.compose);
  if (!parsed.success) return failure(422, 'message_invalide', 'Message invalide.');
  if (JSON.stringify(parsed.data).length > 20_000) return failure(422, 'trop_gros', 'Brouillon trop volumineux.');
  const data = { kind: input.kind, name, channelId: input.channelId, payload: parsed.data as Prisma.InputJsonValue, updatedAt: deps.now() };
  let row;
  if (input.id) {
    const exists = await deps.prisma.discordCenterDraft.findUnique({ where: { id: input.id } });
    if (exists?.createdBy !== actor.userId) return failure(404, 'introuvable', 'Brouillon introuvable.');
    row = await deps.prisma.discordCenterDraft.update({ where: { id: input.id }, data });
  } else {
    if ((await deps.prisma.discordCenterDraft.count()) >= 200)
      return failure(422, 'trop_de_brouillons', 'Limite de 200 brouillons et modèles atteinte.');
    row = await deps.prisma.discordCenterDraft.create({ data: { ...data, createdBy: actor.userId } });
  }
  const d = toDraft(row);
  return d ? { ok: true, draft: d } : failure(500, 'erreur', 'Brouillon illisible.');
}

export async function deleteDraft(deps: Pick<CenterDeps, 'prisma'>, actor: CenterActor, id: string): Promise<boolean> {
  const r = await deps.prisma.discordCenterDraft.deleteMany({ where: { id, createdBy: actor.userId } });
  return r.count > 0;
}

// ---------------------------------------------------------------------------------------------------------------- réglages

export async function saveCenterSettings(
  deps: Pick<CenterDeps, 'prisma' | 'now'>,
  actor: CenterActor,
  input: { readEnabled: boolean; sendEnabled: boolean; blockedChannelIds: string[] },
): Promise<Result<{ settings: Awaited<ReturnType<typeof getCenterSettings>> }>> {
  const blocked = [...new Set(input.blockedChannelIds)];
  if (blocked.some((id) => !isSnowflake(id)) || blocked.length > 200)
    return failure(422, 'identifiant_invalide', 'Liste de salons exclus invalide.');
  if (input.sendEnabled && !input.readEnabled) return failure(422, 'lecture_requise', 'L’écriture exige que la lecture soit activée.');
  await deps.prisma.$transaction(async (tx) => {
    const before = await getCenterSettings(tx);
    await tx.discordCenterSettings.upsert({
      where: { id: 'center' },
      create: {
        id: 'center',
        readEnabled: input.readEnabled,
        sendEnabled: input.sendEnabled,
        blockedChannelIds: blocked,
        updatedBy: actor.userId,
        updatedAt: deps.now(),
      },
      update: {
        readEnabled: input.readEnabled,
        sendEnabled: input.sendEnabled,
        blockedChannelIds: blocked,
        updatedBy: actor.userId,
        updatedAt: deps.now(),
      },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'discord_center.settings_changed',
      ...actorAudit(actor),
      details: {
        readEnabled: [before.readEnabled, input.readEnabled],
        sendEnabled: [before.sendEnabled, input.sendEnabled],
        blockedChannels: blocked.length,
      },
    });
  });
  return { ok: true, settings: await getCenterSettings(deps.prisma) };
}

// ---------------------------------------------------------------------------------------------------------------- journal

export interface LogEntry {
  at: string;
  action: string;
  status: string | null;
  channelId: string | null;
  messageId: string | null;
  errorCode: string | null;
  actor: string;
  collective: boolean;
  attachments: number;
}

/** Journal d'administration : qui a fait quoi, où, avec quel résultat. Jamais le contenu des conversations. */
export async function centerLog(deps: CenterDeps, actor: CenterActor, limit = 100): Promise<LogEntry[]> {
  // Cloisonnement : seuls les salons que l'administrateur voit sur Discord (et non exclus) apparaissent ; Discord injoignable = aucun salon.
  const viewer = await buildViewer(deps, actor);
  const visible =
    'ok' in viewer
      ? new Set<string>()
      : new Set(
          visibleChannels(viewer, actor.discordId)
            .filter((c) => !c.blocked)
            .map((c) => c.id),
        );
  const rows = await deps.prisma.discordCenterMessage.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(limit, 200) });
  const users = await deps.prisma.user.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.actorUserId))] } },
    select: { id: true, username: true },
  });
  const name = new Map(users.map((u) => [u.id, u.username]));
  const audits = await deps.prisma.auditLog.findMany({
    where: { action: { in: ['discord_center.settings_changed', 'discord_center.channel_opened'] } },
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 200),
  });
  const out: LogEntry[] = [
    ...rows.map((r) => ({
      at: r.createdAt.toISOString(),
      action: r.action,
      status: r.status,
      channelId: r.channelId,
      messageId: r.messageId,
      errorCode: r.errorCode,
      actor: name.get(r.actorUserId) ?? 'membre supprimé',
      collective: r.collectiveMention,
      attachments: r.attachments,
    })),
    ...audits.map((a) => ({
      at: a.createdAt.toISOString(),
      action: a.action === 'discord_center.settings_changed' ? 'SETTINGS' : 'OPEN',
      status: null,
      channelId: a.action === 'discord_center.channel_opened' ? a.targetId : null,
      messageId: null,
      errorCode: null,
      actor: a.actorName ?? 'inconnu',
      collective: false,
      attachments: 0,
    })),
  ];
  return out
    .filter((e) => e.channelId === null || visible.has(e.channelId))
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, limit);
}

/** Envois récents d'un administrateur (états en attente / envoyé / erreur affichés dans l'éditeur). */
export async function myRecentSends(deps: Pick<CenterDeps, 'prisma'>, userId: string, channelId?: string) {
  const rows = await deps.prisma.discordCenterMessage.findMany({
    where: { actorUserId: userId, ...(channelId ? { channelId } : {}), action: { in: ['SEND', 'REPLY'] } },
    orderBy: { createdAt: 'desc' },
    take: 15,
  });
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    channelId: r.channelId,
    messageId: r.messageId,
    errorCode: r.errorCode,
    at: r.createdAt.toISOString(),
  }));
}
