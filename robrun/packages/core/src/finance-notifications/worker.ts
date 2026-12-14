import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@robrun/db';
import { loadChannelContext, type ChannelContext } from '../announcements/discord-sync';
import { missingBotPermissions } from '../announcements/discord-permissions';
import { writeAudit } from '../audit';
import { DiscordApiError, DiscordUnavailableError, type DiscordClient } from '../discord/client';
import type { Logger } from '../logger';
import type { NotificationError } from './constants';
import { authorizedRoleIds, channelAudienceVerdict } from './audience';
import { MARKER_PREFIX, buildFinancialMessage, buildTestMessage, loadFinancialMessage } from './message';
import { channelOf, getFinancialNotificationSettings } from './settings';
import type { ChannelKind } from './constants';

const LOCK_MS = 120_000;
const MAX_ATTEMPTS = 8;
const backoffMs = (attempts: number) => Math.min(30_000 * 2 ** Math.max(0, attempts - 1), 15 * 60_000);

export interface NotifyEnv {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  siteUrl: string | null;
  now: () => Date;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
}

async function finish(
  env: NotifyEnv,
  id: string,
  status: 'SENT' | 'FAILED' | 'SKIPPED',
  code: NotificationError | null,
  extra: { messageId?: string } = {},
) {
  // Conditionné à l'état « en attente » : une relance ou une désactivation survenue pendant l'envoi n'est jamais écrasée.
  // Changement d'état et audit dans UNE transaction ; rien n'est audité si un autre traitement a déjà conclu (aucun audit trompeur).
  await env.prisma.$transaction(async (tx) => {
    const r = await tx.financialNotification.updateMany({
      where: { id, status: 'PENDING' },
      data: { status, lastError: code, lockedUntil: null, ...(status === 'SENT' ? { sentAt: env.now(), ...extra } : {}) },
    });
    if (r.count !== 1) return;
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `finance_notification.${status.toLowerCase()}`,
      targetType: 'finance_notification',
      targetId: id,
      details: code ? { code } : {},
    });
  });
}

async function transient(env: NotifyEnv, id: string, attempts: number) {
  const next = attempts + 1;
  if (next >= MAX_ATTEMPTS) return finish(env, id, 'FAILED', 'discord_unavailable');
  await env.prisma.financialNotification.update({
    where: { id },
    data: {
      attempts: next,
      lockedUntil: null,
      lastError: 'discord_unavailable',
      nextAttemptAt: new Date(env.now().getTime() + backoffMs(next)),
    },
  });
}

/**
 * Envoie au plus `limit` notifications en attente. Un échec n'affecte JAMAIS l'opération financière (déjà validée et écrite) : il est
 * consigné sur la ligne (code stable), réessayé avec délai croissant, puis passe en échec à relancer à la main. Aucun doublon : verrou
 * en base et nonce Discord stable (une reprise après plantage entre l'envoi et l'écriture est refusée par Discord).
 */
export async function processFinancialNotificationQueue(env: NotifyEnv, limit = 10): Promise<{ processed: number }> {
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
    const candidate = await env.prisma.financialNotification.findFirst({
      where: { status: 'PENDING', nextAttemptAt: { lte: now }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      orderBy: { nextAttemptAt: 'asc' },
    });
    if (!candidate) break;
    const claim = await env.prisma.financialNotification.updateMany({
      where: { id: candidate.id, status: 'PENDING', OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    if (claim.count !== 1) continue;
    processed++;
    try {
      await processOne(env, candidate, getCtx);
    } catch (error) {
      env.logger?.error('Notification financière : erreur inattendue', { error });
      await finish(env, candidate.id, 'FAILED', 'unknown').catch(() => undefined);
    }
  }
  return { processed };
}

async function processOne(
  env: NotifyEnv,
  row: NonNullable<Awaited<ReturnType<PrismaClient['financialNotification']['findFirst']>>>,
  getCtx: () => Promise<ChannelContext>,
): Promise<void> {
  const settings = await getFinancialNotificationSettings(env.prisma);
  const channelKind = row.channelKind as ChannelKind;
  const channel = channelOf(settings, channelKind);
  if (!channel.enabled || !channel.channelId) return finish(env, row.id, 'SKIPPED', 'disabled');
  try {
    const c = await getCtx();
    const found = c.channels.find((x) => x.id === channel.channelId);
    if (!found) return await finish(env, row.id, 'FAILED', 'channel_not_found');
    if (missingBotPermissions(c.perm, found, { id: c.botId, roleIds: c.botRoleIds }).length > 0)
      return await finish(env, row.id, 'FAILED', 'missing_permissions');
    // Données financières : le salon doit être réservé aux détenteurs de l'historique, vérifié MAINTENANT (rôles et surcharges relus).
    const audience = channelAudienceVerdict(
      c,
      channel.channelId,
      await authorizedRoleIds(env.prisma, row.sourceType as 'CONTRIBUTION' | 'TREASURY'),
    );
    if (!audience.ok) return await finish(env, row.id, 'FAILED', 'audience_not_allowed');
    const site = await env.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } });
    const input = await loadFinancialMessage(
      env.prisma,
      {
        sourceType: row.sourceType as 'CONTRIBUTION' | 'TREASURY',
        sourceId: row.sourceId,
        eventKey: row.eventKey,
        eventKind: row.eventKind as 'CREATED' | 'CORRECTED' | 'CANCELLED',
        channelKind,
        sessionId: row.sessionId,
      },
      { includeReason: settings.includeReason, siteName: site?.displayName ?? 'ROB RUN', siteUrl: env.siteUrl },
    );
    if (!input) return await finish(env, row.id, 'SKIPPED', 'source_missing');
    const marker = row.nonce.slice(0, 12);
    // Reprise sûre : si un envoi précédent a abouti sans que la base le sache (coupure, réponse perdue, délai de Discord dépassé),
    // le message existe déjà dans le salon : on l'adopte au lieu d'en publier un second.
    const already = await findAlreadyPublished(env, channel.channelId, c.botId, marker);
    if (already) return await finish(env, row.id, 'SENT', null, { messageId: already });
    const created = await env.discord.createMessage(channel.channelId, buildFinancialMessage({ ...input, marker }), row.nonce);
    await finish(env, row.id, 'SENT', null, { messageId: created.id });
  } catch (error) {
    if (error instanceof DiscordUnavailableError) return transient(env, row.id, row.attempts);
    if (error instanceof DiscordApiError) {
      if (error.status === 403 || error.status === 401) return finish(env, row.id, 'FAILED', 'missing_permissions');
      if (error.status === 404) return finish(env, row.id, 'FAILED', 'channel_not_found');
      return finish(env, row.id, 'FAILED', 'rejected');
    }
    throw error;
  }
}

/** Cherche, parmi les derniers messages du bot dans le salon, celui qui porte le repère de cette notification. */
async function findAlreadyPublished(env: NotifyEnv, channelId: string, botId: string, marker: string): Promise<string | null> {
  try {
    const recent = await env.discord.listRecentMessages(channelId, 50);
    const hit = recent.find((m) => m.authorId === botId && m.footers.some((f) => f === `${MARKER_PREFIX}${marker}`));
    return hit?.id ?? null;
  } catch (error) {
    // Historique illisible (droit manquant) : on publie quand même, le nonce de Discord protège les doublons récents.
    if (error instanceof DiscordApiError && (error.status === 403 || error.status === 404)) {
      env.logger?.warn('Notification financière : historique du salon illisible, contrôle de doublon limité au nonce');
      return null;
    }
    throw error;
  }
}

export type TestResult = { ok: true } | { ok: false; code: 'not_configured' | NotificationError };

/** Envoie un message de test (aucune donnée financière) dans le salon choisi, après contrôle des droits du bot. Aucune écriture en file. */
export async function sendFinancialTestMessage(
  env: Omit<NotifyEnv, 'siteUrl' | 'now'> & { now?: () => Date },
  actor: { discordId: string; username: string; ip?: string | null },
  channelKind: ChannelKind,
): Promise<TestResult> {
  const settings = await getFinancialNotificationSettings(env.prisma);
  const channelId = channelOf(settings, channelKind).channelId;
  if (!channelId) return { ok: false, code: 'not_configured' };
  try {
    const ctx = await loadChannelContext(env.discord, env.guildId);
    const found = ctx.channels.find((x) => x.id === channelId);
    if (!found) return { ok: false, code: 'channel_not_found' };
    if (missingBotPermissions(ctx.perm, found, { id: ctx.botId, roleIds: ctx.botRoleIds }).length > 0)
      return { ok: false, code: 'missing_permissions' };
    const site = await env.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } });
    await env.discord.createMessage(
      channelId,
      buildTestMessage({ channelKind, siteName: site?.displayName ?? 'ROB RUN', by: actor.username }),
      randomBytes(12).toString('hex'),
    );
  } catch (error) {
    if (error instanceof DiscordUnavailableError) return { ok: false, code: 'discord_unavailable' };
    if (error instanceof DiscordApiError)
      return { ok: false, code: error.status === 404 ? 'channel_not_found' : error.status === 403 ? 'missing_permissions' : 'rejected' };
    throw error;
  }
  await writeAudit(env.prisma, {
    category: 'SYSTEM',
    action: 'finance_notification.test_sent',
    actorDiscordId: actor.discordId,
    actorName: actor.username,
    targetType: 'finance_notification_settings',
    targetId: channelKind,
    ip: actor.ip ?? null,
  });
  return { ok: true };
}
