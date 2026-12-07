import { randomBytes } from 'node:crypto';
import type { AnnouncementDiscordStatus, Db, Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { DiscordApiError, DiscordUnavailableError, type DiscordClient } from '../discord/client';
import { isSnowflake } from '../discord/snowflake';
import type { DiscordChannelData } from '../discord/types';
import type { Logger } from '../logger';
import { buildDiscordAnnouncement } from './discord-embed';
import {
  evaluateChannelPrivacy,
  isPublicToEveryone,
  missingBotPermissions,
  type MissingBotPermission,
  type PermissionContext,
} from './discord-permissions';

/**
 * Publication des annonces sur Discord par le bot existant (aucun webhook). Principes :
 *  - le SALON vient du réglage serveur (jamais du client) ; le client demande seulement « publier » et, au besoin, un rôle à mentionner ;
 *  - une annonce CIBLÉE ne part que dans un salon réservé à ses rôles, revérifié à CHAQUE envoi/modification (permissions relues
 *    sur Discord, fermé par défaut) ; si le salon cesse d'être sûr, le message déjà publié est supprimé ;
 *  - file en base : un seul exécutant par annonce (verrou), nonce Discord stable (anti-doublon), erreurs en codes stables.
 */

export const DISCORD_ERROR_CODES = [
  'channel_not_found',
  'missing_permissions',
  'channel_not_private',
  'mention_not_allowed',
  'message_missing',
  'discord_unavailable',
  'rejected',
  'unknown',
] as const;
export type DiscordSyncErrorCode = (typeof DISCORD_ERROR_CODES)[number];

const LOCK_MS = 120_000;
const MAX_ATTEMPTS = 5;
const SETTINGS_ID = 'announcements';

export interface AnnouncementDiscordDto {
  status: AnnouncementDiscordStatus;
  channelId: string;
  mentionRoleId: string | null;
  lastError: DiscordSyncErrorCode | null;
  publishedAt: string | null;
  /** Lien vers le message Discord (publié uniquement). */
  messageUrl: string | null;
  /** Modification ou suppression en attente d'envoi. */
  deleteRequested: boolean;
}

type DiscordRow = Prisma.AnnouncementDiscordGetPayload<object>;

export function toDiscordDto(row: DiscordRow | null | undefined, guildId: string | null): AnnouncementDiscordDto | null {
  if (!row) return null;
  return {
    status: row.status,
    channelId: row.channelId,
    mentionRoleId: row.mentionRoleId,
    lastError: (DISCORD_ERROR_CODES as readonly string[]).includes(row.lastError ?? '')
      ? (row.lastError as DiscordSyncErrorCode)
      : row.lastError
        ? 'unknown'
        : null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    messageUrl:
      row.messageId && row.status !== 'DELETED' && guildId
        ? `https://discord.com/channels/${guildId}/${row.channelId}/${row.messageId}`
        : null,
    deleteRequested: row.deleteRequested,
  };
}

const newNonce = () => randomBytes(18).toString('base64url'); // 24 caractères (Discord : 25 maximum)

// ------------------------------------------------------------------ file d'attente (appelée dans la transaction de l'annonce)

export async function queueDiscordOnCreate(
  tx: Db,
  p: { announcementId: string; channelId: string; mentionRoleId: string | null; version: number; requestedBy: string },
): Promise<void> {
  await tx.announcementDiscord.create({
    data: {
      announcementId: p.announcementId,
      channelId: p.channelId,
      mentionRoleId: p.mentionRoleId,
      desiredVersion: p.version,
      nonce: newNonce(),
      requestedBy: p.requestedBy,
    },
  });
}

/**
 * Modification d'une annonce : `request` indéfini = on conserve l'état de synchronisation (la modification est répercutée si
 * le message existe) ; `{publish:false}` = retirer de Discord ; `{publish:true}` = publier (ou republier).
 */
export async function queueDiscordOnUpdate(
  tx: Db,
  p: {
    announcementId: string;
    version: number;
    requestedBy: string;
    request?: { publish: false } | { publish: true; channelId: string; mentionRoleId: string | null };
  },
): Promise<void> {
  const row = await tx.announcementDiscord.findUnique({ where: { announcementId: p.announcementId } });
  const req = p.request;
  if (!row) {
    if (req?.publish)
      await queueDiscordOnCreate(tx, {
        announcementId: p.announcementId,
        channelId: req.channelId,
        mentionRoleId: req.mentionRoleId,
        version: p.version,
        requestedBy: p.requestedBy,
      });
    return;
  }
  if (req && !req.publish) {
    if (row.status === 'DELETED' || (!row.messageId && row.status !== 'PENDING')) {
      await tx.announcementDiscord.update({
        where: { announcementId: row.announcementId },
        data: { deleteRequested: true, status: 'DELETED', desiredVersion: p.version, lastError: null },
      });
    } else {
      await tx.announcementDiscord.update({
        where: { announcementId: row.announcementId },
        data: {
          deleteRequested: true,
          status: 'PENDING',
          desiredVersion: p.version,
          attempts: 0,
          lastError: null,
          nextAttemptAt: new Date(0),
          lockedUntil: null,
        },
      });
    }
    return;
  }
  const hasMessage = Boolean(row.messageId) && row.status !== 'DELETED';
  const republish = Boolean(req?.publish) && (row.deleteRequested || row.status === 'DELETED' || !hasMessage);
  await tx.announcementDiscord.update({
    where: { announcementId: row.announcementId },
    data: {
      desiredVersion: p.version,
      status: 'PENDING',
      attempts: 0,
      lastError: null,
      nextAttemptAt: new Date(0),
      lockedUntil: null,
      deleteRequested: false,
      ...(republish && req?.publish
        ? { channelId: req.channelId, mentionRoleId: req.mentionRoleId, messageId: null, nonce: newNonce(), publishedAt: null }
        : !hasMessage
          ? { nonce: newNonce() }
          : {}),
    },
  });
}

/** Archivage : le message est supprimé de Discord. Restauration : il est republié (un nouveau message, nouveau nonce). */
export async function queueDiscordOnArchive(tx: Db, p: { announcementId: string; version: number; archived: boolean }): Promise<void> {
  const row = await tx.announcementDiscord.findUnique({ where: { announcementId: p.announcementId } });
  if (!row) return;
  if (p.archived) {
    if (row.status === 'DELETED' || (!row.messageId && row.status !== 'PENDING')) {
      await tx.announcementDiscord.update({
        where: { announcementId: row.announcementId },
        data: { deleteRequested: true, status: 'DELETED', desiredVersion: p.version },
      });
      return;
    }
    await tx.announcementDiscord.update({
      where: { announcementId: row.announcementId },
      data: {
        deleteRequested: true,
        status: 'PENDING',
        desiredVersion: p.version,
        attempts: 0,
        lastError: null,
        nextAttemptAt: new Date(0),
        lockedUntil: null,
      },
    });
    return;
  }
  // Restauration : on ne republie que si l'annonce avait été retirée PAR l'archivage (demande de suppression en cours ou faite).
  if (!row.deleteRequested && row.status !== 'DELETED') return;
  await tx.announcementDiscord.update({
    where: { announcementId: row.announcementId },
    data: {
      deleteRequested: false,
      status: 'PENDING',
      desiredVersion: p.version,
      attempts: 0,
      lastError: null,
      nextAttemptAt: new Date(0),
      lockedUntil: null,
      messageId: row.status === 'DELETED' ? null : row.messageId,
      nonce: row.status === 'DELETED' ? newNonce() : row.nonce,
      publishedAt: row.status === 'DELETED' ? null : row.publishedAt,
    },
  });
}

export interface DiscordActor {
  discordId: string;
  username: string;
  ip?: string | null;
}

/** Relance manuelle d'une publication en erreur. Une relance sur un message disparu de Discord en republie un nouveau. */
export async function retryDiscordPublication(
  prisma: PrismaClient,
  actor: DiscordActor,
  announcementId: string,
): Promise<{ ok: true } | { ok: false; code: 'not_found' | 'not_in_error' }> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.announcementDiscord.findUnique({ where: { announcementId } });
    if (!row) return { ok: false as const, code: 'not_found' as const };
    if (row.status !== 'ERROR') return { ok: false as const, code: 'not_in_error' as const };
    const lost = row.lastError === 'message_missing';
    const { count } = await tx.announcementDiscord.updateMany({
      where: { announcementId, status: 'ERROR' },
      data: {
        status: 'PENDING',
        attempts: 0,
        lastError: null,
        nextAttemptAt: new Date(0),
        lockedUntil: null,
        ...(lost ? { messageId: null, nonce: newNonce(), publishedAt: null } : {}),
      },
    });
    if (count === 0) return { ok: false as const, code: 'not_in_error' as const };
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'announcement.discord_retry',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'announcement',
      targetId: announcementId,
      ip: actor.ip ?? null,
    });
    return { ok: true as const };
  });
}

// ------------------------------------------------------------------ réglage : salon de destination

export async function getAnnouncementChannelId(db: Db): Promise<string | null> {
  const row = await db.announcementDiscordSettings.findUnique({ where: { id: SETTINGS_ID } });
  return row?.channelId && isSnowflake(row.channelId) ? row.channelId : null;
}

export async function setAnnouncementChannelId(
  prisma: PrismaClient,
  actor: DiscordActor,
  channelId: string | null,
  now: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.announcementDiscordSettings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, channelId, updatedBy: actor.username.slice(0, 100), updatedAt: now },
      update: { channelId, updatedBy: actor.username.slice(0, 100), updatedAt: now },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'announcement.discord_channel_set',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'announcement_channel',
      targetId: channelId,
      details: { configured: channelId !== null },
      ip: actor.ip ?? null,
    });
  });
}

// ------------------------------------------------------------------ contexte Discord et contrôles (aperçu ET publication)

export interface ChannelContext {
  botId: string;
  perm: PermissionContext;
  channels: DiscordChannelData[];
  botRoleIds: string[];
}

/** Relit sur Discord les rôles, les salons et les rôles du bot. Toute panne lève DiscordUnavailableError : jamais de décision sans données. */
export async function loadChannelContext(discord: DiscordClient, guildId: string): Promise<ChannelContext> {
  const [bot, roles, channels] = await Promise.all([
    discord.getBotUser(),
    discord.getGuildRoles(guildId),
    discord.listGuildTextChannels(guildId),
  ]);
  if (!bot) throw new DiscordUnavailableError('Jeton du bot refusé');
  const member = await discord.getGuildMember(guildId, bot.id);
  return { botId: bot.id, perm: { guildId, roles }, channels, botRoleIds: member?.roles ?? [] };
}

export interface ChannelChoice {
  id: string;
  name: string;
  position: number;
  /** Le bot peut-il y publier ? Sinon `missing` liste les droits manquants. */
  botCanPost: boolean;
  missing: MissingBotPermission[];
  publicToEveryone: boolean;
}

export function describeChannels(ctx: ChannelContext): ChannelChoice[] {
  return ctx.channels
    .map((c) => {
      const missing = missingBotPermissions(ctx.perm, c, { id: ctx.botId, roleIds: ctx.botRoleIds });
      return {
        id: c.id,
        name: c.name,
        position: c.position,
        botCanPost: missing.length === 0,
        missing,
        publicToEveryone: isPublicToEveryone(ctx.perm, c),
      };
    })
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export type PublishCheck =
  | { ok: true; warnings: ('public_channel' | 'targets_cannot_see')[] }
  | {
      ok: false;
      code: 'channel_not_found' | 'missing_permissions' | 'channel_not_private' | 'mention_not_allowed';
      missing?: MissingBotPermission[];
      leaks?: string[];
    };

/** Règle UNIQUE de publication, partagée par l'aperçu, la demande et le worker. */
export function checkPublishTarget(
  ctx: ChannelContext,
  channelId: string,
  p: { targetRoleIds: readonly string[]; mentionRoleId: string | null },
): PublishCheck {
  const channel = ctx.channels.find((c) => c.id === channelId);
  if (!channel) return { ok: false, code: 'channel_not_found' };
  const missing = missingBotPermissions(ctx.perm, channel, { id: ctx.botId, roleIds: ctx.botRoleIds });
  if (missing.length) return { ok: false, code: 'missing_permissions', missing };

  const warnings: ('public_channel' | 'targets_cannot_see')[] = [];
  if (p.targetRoleIds.length > 0) {
    // Un salon d'annonces peut être suivi par d'autres serveurs (diffusion) : jamais pour une annonce réservée.
    if (channel.type === 5) return { ok: false, code: 'channel_not_private', leaks: ["salon d'annonces (diffusable)"] };
    const verdict = evaluateChannelPrivacy(ctx.perm, channel, p.targetRoleIds, { ignoreMemberIds: [ctx.botId] });
    if (!verdict.private) return { ok: false, code: 'channel_not_private', leaks: verdict.leaks.map((l) => l.name) };
    if (!verdict.reachesTargets) warnings.push('targets_cannot_see');
  } else if (isPublicToEveryone(ctx.perm, channel)) warnings.push('public_channel');

  if (p.mentionRoleId) {
    const role = ctx.perm.roles.find((r) => r.id === p.mentionRoleId);
    const canPing = Boolean(role?.mentionable); // jamais via « Mentionner @everyone » : le bot n'a pas ce droit
    const allowedByTargets = p.targetRoleIds.length === 0 || p.targetRoleIds.includes(p.mentionRoleId);
    if (!role || role.id === ctx.perm.guildId || role.managed || !canPing || !allowedByTargets)
      return { ok: false, code: 'mention_not_allowed' };
  }
  return { ok: true, warnings };
}

// ------------------------------------------------------------------ worker (bot)

export interface SyncEnv {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  siteUrl: string | null;
  now: () => Date;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
}

const backoffMs = (attempts: number) => Math.min(30_000 * 2 ** Math.max(0, attempts - 1), 15 * 60_000);

/** Traite au plus `limit` annonces en attente. Sans erreur remontée : chaque échec est consigné sur la ligne (code stable). */
export async function processAnnouncementDiscordQueue(env: SyncEnv, limit = 10): Promise<{ processed: number }> {
  let processed = 0;
  let ctx: ChannelContext | null = null;
  let ctxError: Error | null = null;
  const getCtx = async (): Promise<ChannelContext> => {
    if (ctx) return ctx;
    if (ctxError) throw ctxError;
    try {
      ctx = await loadChannelContext(env.discord, env.guildId);
      return ctx;
    } catch (error) {
      ctxError = error instanceof Error ? error : new DiscordUnavailableError('Contexte Discord indisponible', error);
      throw ctxError;
    }
  };
  for (let i = 0; i < limit; i++) {
    const now = env.now();
    const candidate = await env.prisma.announcementDiscord.findFirst({
      where: { status: 'PENDING', nextAttemptAt: { lte: now }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      orderBy: { nextAttemptAt: 'asc' },
      select: { announcementId: true },
    });
    if (!candidate) break;
    // Verrou atomique : si un autre exécutant l'a pris entre-temps, on passe (aucun double envoi).
    const claim = await env.prisma.announcementDiscord.updateMany({
      where: { announcementId: candidate.announcementId, status: 'PENDING', OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    if (claim.count !== 1) continue;
    processed++;
    try {
      await processOne(env, candidate.announcementId, getCtx);
    } catch (error) {
      env.logger?.error('Synchronisation d’annonce : erreur inattendue', { error });
      await fail(env, candidate.announcementId, 'unknown').catch(() => undefined);
    }
  }
  return { processed };
}

async function fail(
  env: SyncEnv,
  announcementId: string,
  code: DiscordSyncErrorCode,
  opts: { clearMessage?: boolean; audit?: boolean } = {},
): Promise<void> {
  await env.prisma.announcementDiscord.update({
    where: { announcementId },
    data: { status: 'ERROR', lastError: code, lockedUntil: null, ...(opts.clearMessage ? { messageId: null } : {}) },
  });
  await writeAudit(env.prisma, {
    category: 'SYSTEM',
    action: 'announcement.discord_failed',
    targetType: 'announcement',
    targetId: announcementId,
    details: { code },
  });
}

/** `retryForever` : un retrait de message à effectuer ne passe jamais en erreur tant que Discord est injoignable (le message doit disparaître). */
async function transient(env: SyncEnv, announcementId: string, attempts: number, retryForever = false): Promise<void> {
  const next = attempts + 1;
  if (next >= MAX_ATTEMPTS && !retryForever) return fail(env, announcementId, 'discord_unavailable');
  await env.prisma.announcementDiscord.update({
    where: { announcementId },
    data: {
      attempts: next,
      lockedUntil: null,
      nextAttemptAt: new Date(env.now().getTime() + backoffMs(next)),
      lastError: 'discord_unavailable',
    },
  });
}

async function processOne(env: SyncEnv, announcementId: string, getCtx: () => Promise<ChannelContext>): Promise<void> {
  const row = await env.prisma.announcementDiscord.findUnique({ where: { announcementId } });
  if (row?.status !== 'PENDING') return;
  const ann = await env.prisma.announcement.findUnique({ where: { id: announcementId }, include: { roles: true } });
  if (!ann) return; // supprimée en cascade
  const now = env.now();
  const processedVersion = row.desiredVersion;
  let removing = false;

  const finish = async (data: Prisma.AnnouncementDiscordUpdateInput) => {
    // Écriture CONDITIONNELLE à la version traitée : une modification, un archivage ou un retrait arrivés pendant l'envoi ne sont
    // jamais écrasés (la ligne repasse en attente et sera traitée au tour suivant).
    const done = await env.prisma.announcementDiscord.updateMany({
      where: { announcementId, desiredVersion: processedVersion },
      data: {
        ...(data as Prisma.AnnouncementDiscordUpdateManyMutationInput),
        syncedVersion: processedVersion,
        attempts: 0,
        lastError: null,
        lockedUntil: null,
      },
    });
    if (done.count === 0) {
      await env.prisma.announcementDiscord.update({
        where: { announcementId },
        data: {
          status: 'PENDING',
          nextAttemptAt: new Date(0),
          lockedUntil: null,
          ...('messageId' in data ? { messageId: data.messageId as string | null } : {}),
        },
      });
    }
  };

  try {
    // 1) Suppression demandée (archivage ou retrait de Discord).
    if (row.deleteRequested || ann.archivedAt) {
      if (row.messageId) await env.discord.deleteMessage(row.channelId, row.messageId);
      await finish({ status: 'DELETED', messageId: null });
      await writeAudit(env.prisma, {
        category: 'SYSTEM',
        action: 'announcement.discord_deleted',
        targetType: 'announcement',
        targetId: announcementId,
      });
      return;
    }
    // 2) Annonce programmée : on attend l'heure de publication.
    if (ann.publishAt > now) {
      await env.prisma.announcementDiscord.update({ where: { announcementId }, data: { lockedUntil: null, nextAttemptAt: ann.publishAt } });
      return;
    }
    // 3) Contrôles de salon / confidentialité sur des données FRAÎCHES.
    const c = await getCtx();
    const targetRoleIds = ann.roles.map((r) => r.roleId);
    const check = checkPublishTarget(c, row.channelId, { targetRoleIds, mentionRoleId: row.messageId ? null : row.mentionRoleId });
    if (!check.ok) {
      // Un salon devenu public pour une annonce ciblée : on retire le message déjà publié avant tout.
      if (
        row.messageId &&
        (check.code === 'channel_not_private' || check.code === 'channel_not_found' || check.code === 'missing_permissions')
      ) {
        // La suppression n'est JAMAIS avalée : tant qu'elle n'a pas réussi (ou 404), le message reste suivi.
        removing = true;
        await env.discord.deleteMessage(row.channelId, row.messageId);
        return fail(env, announcementId, check.code, { clearMessage: true });
      }
      return fail(env, announcementId, check.code);
    }
    const settings = await env.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true, primaryColor: true } });
    const message = buildDiscordAnnouncement({
      title: ann.title,
      content: ann.content,
      importance: ann.importance,
      author: ann.createdBy,
      publishAt: ann.publishAt,
      siteName: settings?.displayName ?? 'ROB RUN',
      primaryColor: settings?.primaryColor ?? '#c0392b',
      siteUrl: env.siteUrl,
      mentionRoleId: row.messageId ? null : row.mentionRoleId,
    });
    if (row.messageId) {
      // Modification : le contenu (donc la mention) n'est jamais renvoyé, pour ne pas notifier de nouveau.
      const done = await env.discord.editMessage(row.channelId, row.messageId, {
        ...message,
        content: row.mentionRoleId ? `<@&${row.mentionRoleId}>` : '',
      });
      if (!done) return fail(env, announcementId, 'message_missing');
      await finish({ status: 'PUBLISHED' });
      await writeAudit(env.prisma, {
        category: 'SYSTEM',
        action: 'announcement.discord_updated',
        targetType: 'announcement',
        targetId: announcementId,
      });
      return;
    }
    const created = await env.discord.createMessage(row.channelId, message, row.nonce);
    await env.prisma.announcementDiscord.update({ where: { announcementId }, data: { messageId: created.id } }); // mémorisé immédiatement
    await finish({ status: 'PUBLISHED', publishedAt: now });
    await writeAudit(env.prisma, {
      category: 'SYSTEM',
      action: 'announcement.discord_published',
      targetType: 'announcement',
      targetId: announcementId,
      details: { mention: Boolean(row.mentionRoleId) },
    });
  } catch (error) {
    if (error instanceof DiscordUnavailableError) return transient(env, announcementId, row.attempts, removing || row.deleteRequested);
    if (error instanceof DiscordApiError) {
      // Suppression refusée (droits perdus) : on garde le message suivi et on le signale ; une relance retentera.
      if (error.status === 403 || error.status === 401) return fail(env, announcementId, 'missing_permissions');
      if (error.status === 404) return fail(env, announcementId, 'channel_not_found');
      return fail(env, announcementId, 'rejected');
    }
    throw error;
  }
}

/**
 * Balayage de CONFIDENTIALITÉ des annonces ciblées déjà publiées : si un administrateur Discord a ouvert le salon ou ajouté un
 * accès depuis la publication, le message est supprimé (statut erreur `channel_not_private`). À appeler périodiquement (bot).
 */
export async function recheckPublishedPrivacy(env: SyncEnv): Promise<{ removed: number }> {
  const rows = await env.prisma.announcementDiscord.findMany({
    where: { status: 'PUBLISHED', messageId: { not: null }, announcement: { roles: { some: {} } } },
    include: { announcement: { include: { roles: true } } },
    take: 50,
  });
  if (rows.length === 0) return { removed: 0 };
  const ctx = await loadChannelContext(env.discord, env.guildId); // panne Discord : exception, rien n'est décidé
  let removed = 0;
  for (const row of rows) {
    const check = checkPublishTarget(ctx, row.channelId, {
      targetRoleIds: row.announcement.roles.map((r) => r.roleId),
      mentionRoleId: null,
    });
    if (check.ok || check.code === 'mention_not_allowed' || !row.messageId) continue;
    await env.discord.deleteMessage(row.channelId, row.messageId);
    await env.prisma.announcementDiscord.updateMany({
      where: { announcementId: row.announcementId, messageId: row.messageId },
      data: { status: 'ERROR', lastError: check.code, messageId: null },
    });
    await writeAudit(env.prisma, {
      category: 'SYSTEM',
      action: 'announcement.discord_failed',
      targetType: 'announcement',
      targetId: row.announcementId,
      details: { code: check.code, sweep: true },
    });
    removed++;
  }
  return { removed };
}
