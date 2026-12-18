import type { Prisma } from '@robrun/db';
import {
  loadChannelContext,
  checkPublishTarget,
  type ChannelContext,
  type DiscordSyncErrorCode,
  type SyncEnv,
} from '../announcements/discord-sync';
import { writeAudit } from '../audit';
import { DiscordApiError, DiscordUnavailableError } from '../discord/client';
import { isSnowflake } from '../discord/snowflake';
import { REMINDER_GRACE_MS } from './constants';
import { buildWipeMessage } from '../departures/embed';
import type { WipeRegion } from '../departures/constants';
import { DIFFICULTY_LABEL, isDifficulty } from '../command/templates';
import { buildEventMessage, buildEventNotice, buildEventReminder, type EventPlanSummary } from './embed';
import { endOf, eventPhase } from './service';

/**
 * Bot : publication des opérations, avis (modification importante / annulation) et rappels.
 *
 * Anti-doublon :
 *  - un verrou en base par ligne (un seul exécutant, même avec deux instances du bot) ;
 *  - un `nonce` STABLE par message (Discord refuse de recréer un message déjà accepté, même après une coupure réseau) ;
 *  - l'envoi est marqué « en cours » (`sendStartedAt`, `attempts`) AVANT l'appel ; l'identifiant du message est enregistré dès la réponse ;
 *  - une issue incertaine depuis plus de 10 minutes n'est JAMAIS rejouée (statut UNCERTAIN) : mieux vaut un rappel manquant qu'un doublon ;
 *  - un rappel arrivé en retard (> 30 min) ou après le début est abandonné.
 */

const LOCK_MS = 120_000;
const MAX_ATTEMPTS = 6;
const UNCERTAIN_AFTER_MS = 10 * 60_000;
const MAX_MENTIONS = 80;

const backoffMs = (attempts: number) => Math.min(15_000 * 2 ** Math.max(0, attempts - 1), 2 * 60_000);

function makeCtxLoader(env: SyncEnv): () => Promise<ChannelContext> {
  let ctx: ChannelContext | null = null;
  let err: Error | null = null;
  return async () => {
    if (ctx) return ctx;
    if (err) throw err;
    try {
      ctx = await loadChannelContext(env.discord, env.guildId);
      return ctx;
    } catch (error) {
      err = error instanceof Error ? error : new DiscordUnavailableError('Contexte Discord indisponible', error);
      throw err;
    }
  };
}

async function siteLook(env: SyncEnv) {
  const s = await env.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true, primaryColor: true } });
  return { siteName: s?.displayName ?? 'ROB RUN', primaryColor: s?.primaryColor ?? '#c0392b' };
}

/** Résumé du plan pour l'annonce (null = opération sans plan COMMAND CENTER : annonce inchangée). Jamais de budget ni d'équipement. */
async function planSummary(env: SyncEnv, eventId: string): Promise<EventPlanSummary | null> {
  const plan = await env.prisma.operationPlan.findUnique({
    where: { eventId },
    select: {
      difficulty: true,
      lifecycle: true,
      briefing: true,
      minParticipants: true,
      leaderDiscordId: true,
      objectives: { where: { isMain: true }, orderBy: { position: 'asc' }, take: 1, select: { label: true } },
    },
  });
  if (!plan) return null;
  const leader = plan.leaderDiscordId
    ? await env.prisma.user.findUnique({ where: { discordId: plan.leaderDiscordId }, select: { username: true } })
    : null;
  return {
    difficultyLabel: isDifficulty(plan.difficulty) ? DIFFICULTY_LABEL[plan.difficulty] : 'Standard',
    lifecycle: plan.lifecycle,
    mainObjective: plan.objectives[0]?.label ?? null,
    leaderName: leader?.username ?? null,
    minParticipants: plan.minParticipants,
    hasBriefing: plan.briefing.trim().length > 0,
  };
}

/** Membres à notifier : « présent » ou « incertain », identifiants Discord réels uniquement (jamais un pseudonyme d'effacement). */
async function audienceOf(env: SyncEnv, eventId: string): Promise<string[]> {
  const rows = await env.prisma.clanEventParticipation.findMany({
    where: { eventId, response: { in: ['PRESENT', 'MAYBE'] } },
    orderBy: [{ response: 'asc' }, { respondedAt: 'asc' }],
    select: { memberDiscordId: true },
    take: MAX_MENTIONS * 2,
  });
  return rows
    .map((r) => r.memberDiscordId)
    .filter(isSnowflake)
    .slice(0, MAX_MENTIONS);
}

// =============================================================================================== message de l'opération

export async function processEventDiscordQueue(env: SyncEnv, limit = 10): Promise<{ processed: number }> {
  const getCtx = makeCtxLoader(env);
  let processed = 0;
  for (let i = 0; i < limit; i++) {
    const now = env.now();
    const lockFree = [{ lockedUntil: null }, { lockedUntil: { lt: now } }];
    const candidate = await env.prisma.clanEventDiscord.findFirst({
      where: { status: 'PENDING', nextAttemptAt: { lte: now }, OR: lockFree },
      orderBy: { nextAttemptAt: 'asc' },
      select: { eventId: true },
    });
    if (!candidate) break;
    const claim = await env.prisma.clanEventDiscord.updateMany({
      where: { eventId: candidate.eventId, status: 'PENDING', OR: lockFree },
      data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    if (claim.count !== 1) continue;
    processed++;
    try {
      await syncOne(env, candidate.eventId, getCtx);
    } catch (error) {
      env.logger?.error('Synchronisation d’opération : erreur inattendue', { error });
      await failMessage(env, candidate.eventId, 'unknown').catch(() => undefined);
    }
  }
  return { processed };
}

async function failMessage(env: SyncEnv, eventId: string, code: DiscordSyncErrorCode, clearMessage = false): Promise<void> {
  await env.prisma.clanEventDiscord.update({
    where: { eventId },
    data: { status: 'ERROR', lastError: code, lockedUntil: null, ...(clearMessage ? { messageId: null } : {}) },
  });
  await writeAudit(env.prisma, {
    category: 'SYSTEM',
    action: 'event.discord_failed',
    targetType: 'event',
    targetId: eventId,
    details: { code },
  });
}

async function transientMessage(env: SyncEnv, eventId: string, attempts: number): Promise<void> {
  const next = attempts + 1;
  if (next >= MAX_ATTEMPTS + 3) return failMessage(env, eventId, 'discord_unavailable');
  await env.prisma.clanEventDiscord.update({
    where: { eventId },
    data: {
      attempts: next,
      lockedUntil: null,
      nextAttemptAt: new Date(env.now().getTime() + backoffMs(next) * 2),
      lastError: 'discord_unavailable',
    },
  });
}

async function syncOne(env: SyncEnv, eventId: string, getCtx: () => Promise<ChannelContext>): Promise<void> {
  const row = await env.prisma.clanEventDiscord.findUnique({ where: { eventId } });
  if (row?.status !== 'PENDING') return;
  const ev = await env.prisma.clanEvent.findUnique({ where: { id: eventId }, include: { roles: true } });
  if (!ev) return;
  const wipe = await env.prisma.wipeDeparture.findUnique({ where: { eventId } });
  const now = env.now();
  const version = row.desiredVersion;

  const finish = async (data: Prisma.ClanEventDiscordUpdateManyMutationInput) => {
    // Écriture conditionnelle à la version traitée : une réponse arrivée pendant l'envoi relance un tour (rien n'est perdu).
    const done = await env.prisma.clanEventDiscord.updateMany({
      where: { eventId, desiredVersion: version },
      data: { ...data, syncedVersion: version, attempts: 0, lastError: null, lockedUntil: null },
    });
    if (done.count === 0)
      await env.prisma.clanEventDiscord.update({
        where: { eventId },
        data: {
          status: 'PENDING',
          nextAttemptAt: new Date(0),
          lockedUntil: null,
          ...('messageId' in data ? { messageId: data.messageId as string | null } : {}),
        },
      });
  };

  try {
    const c = await getCtx();
    const check = checkPublishTarget(c, row.channelId, {
      targetRoleIds: ev.roles.map((r) => r.roleId),
      mentionRoleId: row.messageId ? null : (wipe?.mentionRoleId ?? null),
    });
    if (!check.ok) {
      if (
        row.messageId &&
        (check.code === 'channel_not_private' || check.code === 'channel_not_found' || check.code === 'missing_permissions')
      ) {
        await env.discord.deleteMessage(row.channelId, row.messageId);
        return failMessage(env, eventId, check.code, true);
      }
      return failMessage(env, eventId, check.code);
    }
    const counts = { present: 0, absent: 0, maybe: 0 };
    for (const g of await env.prisma.clanEventParticipation.groupBy({ by: ['response'], where: { eventId }, _count: { _all: true } })) {
      if (g.response === 'PRESENT') counts.present = g._count._all;
      else if (g.response === 'ABSENT') counts.absent = g._count._all;
      else counts.maybe = g._count._all;
    }
    const phase = eventPhase({ status: ev.status, startsAt: ev.startsAt, endsAt: endOf(ev.startsAt, ev.durationMinutes) }, now);
    const message = wipe
      ? buildWipeMessage({
          id: ev.id,
          startsAt: ev.startsAt,
          serverName: wipe.serverName,
          region: (wipe.region === 'NA' ? 'NA' : 'EU') satisfies WipeRegion,
          message: wipe.message,
          organizerName: ev.organizerName,
          phase,
          counts,
          mentionRoleId: wipe.mentionRoleId,
          firstPublication: !row.messageId,
          siteUrl: env.siteUrl,
          ...(await siteLook(env)),
        })
      : buildEventMessage({
          id: ev.id,
          title: ev.title,
          description: ev.description,
          objective: ev.objective,
          startsAt: ev.startsAt,
          durationMinutes: ev.durationMinutes,
          capacity: ev.capacity,
          organizerName: ev.organizerName,
          phase: eventPhase({ status: ev.status, startsAt: ev.startsAt, endsAt: endOf(ev.startsAt, ev.durationMinutes) }, now),
          counts,
          restricted: ev.roles.length > 0,
          siteUrl: env.siteUrl,
          plan: await planSummary(env, eventId),
          ...(await siteLook(env)),
        });
    if (row.messageId) {
      const done = await env.discord.editMessage(row.channelId, row.messageId, message);
      if (!done) return failMessage(env, eventId, 'message_missing');
      await finish({ status: 'PUBLISHED' });
      return;
    }
    const created = await env.discord.createMessage(row.channelId, message, row.nonce);
    await env.prisma.clanEventDiscord.update({ where: { eventId }, data: { messageId: created.id } }); // mémorisé immédiatement
    await finish({ status: 'PUBLISHED', publishedAt: now });
    await writeAudit(env.prisma, { category: 'SYSTEM', action: 'event.discord_published', targetType: 'event', targetId: eventId });
  } catch (error) {
    if (error instanceof DiscordUnavailableError) return transientMessage(env, eventId, row.attempts);
    if (error instanceof DiscordApiError) {
      if (error.status === 403 || error.status === 401) return failMessage(env, eventId, 'missing_permissions');
      if (error.status === 404) return failMessage(env, eventId, 'channel_not_found');
      return failMessage(env, eventId, 'rejected');
    }
    throw error;
  }
}

/**
 * Balayage périodique : (1) retire le message d'une opération RÉSERVÉE si son salon n'est plus réservé aux bons rôles ;
 * (2) referme le message (plus de boutons) des opérations commencées depuis la dernière synchronisation.
 */
export async function sweepPublishedEvents(env: SyncEnv): Promise<{ removed: number; closed: number }> {
  const now = env.now();
  let removed = 0;
  let closed = 0;
  const restricted = await env.prisma.clanEventDiscord.findMany({
    where: { status: 'PUBLISHED', messageId: { not: null }, event: { roles: { some: {} }, status: 'OPEN', endsAt: { gt: now } } },
    include: { event: { include: { roles: true } } },
    take: 50,
  });
  if (restricted.length) {
    const ctx = await loadChannelContext(env.discord, env.guildId);
    for (const row of restricted) {
      const check = checkPublishTarget(ctx, row.channelId, { targetRoleIds: row.event.roles.map((r) => r.roleId), mentionRoleId: null });
      if (check.ok || check.code === 'mention_not_allowed' || !row.messageId) continue;
      await env.discord.deleteMessage(row.channelId, row.messageId);
      await env.prisma.clanEventDiscord.updateMany({
        where: { eventId: row.eventId, messageId: row.messageId },
        data: { status: 'ERROR', lastError: check.code, messageId: null },
      });
      await writeAudit(env.prisma, {
        category: 'SYSTEM',
        action: 'event.discord_failed',
        targetType: 'event',
        targetId: row.eventId,
        details: { code: check.code, sweep: true },
      });
      removed++;
    }
  }
  const started = await env.prisma.clanEventDiscord.findMany({
    where: { status: 'PUBLISHED', messageId: { not: null }, event: { startsAt: { lte: now }, status: 'OPEN' } },
    select: { eventId: true, updatedAt: true, event: { select: { startsAt: true } } },
    take: 50,
  });
  for (const r of started) {
    if (r.updatedAt >= r.event.startsAt) continue;
    await env.prisma.clanEventDiscord.updateMany({
      where: { eventId: r.eventId, status: 'PUBLISHED' },
      data: {
        desiredVersion: { increment: 1 },
        status: 'PENDING',
        attempts: 0,
        lastError: null,
        nextAttemptAt: new Date(0),
        lockedUntil: null,
      },
    });
    closed++;
  }
  return { removed, closed };
}

// =============================================================================================== envois uniques (avis, rappels)

interface Job {
  id: string;
  attempts: number;
  sendStartedAt: Date | null;
  nonce: string;
}
interface JobTable {
  label: 'reminder' | 'notice';
  start(job: Job, now: Date): Promise<void>;
  sent(job: Job, messageId: string, now: Date): Promise<void>;
  retry(job: Job, next: Date, attempts: number): Promise<void>;
  final(job: Job, status: 'SKIPPED' | 'ERROR' | 'UNCERTAIN', code: string): Promise<void>;
}

/**
 * Envoi d'UN message avec la garantie « au plus une fois » décrite plus haut. `send` ne doit rien faire d'autre que l'appel Discord.
 */
async function deliver(env: SyncEnv, t: JobTable, job: Job, eventId: string, send: () => Promise<{ id: string }>): Promise<void> {
  const now = env.now();
  if (job.attempts > 0 && job.sendStartedAt && now.getTime() - job.sendStartedAt.getTime() > UNCERTAIN_AFTER_MS) {
    await t.final(job, 'UNCERTAIN', 'uncertain');
    await writeAudit(env.prisma, { category: 'SYSTEM', action: `event.${t.label}_uncertain`, targetType: 'event', targetId: eventId });
    return;
  }
  await t.start(job, now);
  try {
    const msg = await send();
    await t.sent(job, msg.id, env.now());
    await writeAudit(env.prisma, { category: 'SYSTEM', action: `event.${t.label}_sent`, targetType: 'event', targetId: eventId });
  } catch (error) {
    if (error instanceof DiscordUnavailableError) {
      const attempts = job.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) return t.final(job, 'ERROR', 'discord_unavailable');
      return t.retry(job, new Date(env.now().getTime() + backoffMs(attempts)), attempts);
    }
    if (error instanceof DiscordApiError)
      return t.final(
        job,
        'ERROR',
        error.status === 403 || error.status === 401 ? 'missing_permissions' : error.status === 404 ? 'channel_not_found' : 'rejected',
      );
    throw error;
  }
}

/** Contrôle commun : le message de l'opération est publié, et son salon est (resté) autorisé pour ces rôles. */
async function targetChannel(
  env: SyncEnv,
  getCtx: () => Promise<ChannelContext>,
  eventId: string,
  roleIds: string[],
): Promise<{ ok: true; channelId: string } | { ok: false; wait: boolean; code: string }> {
  const d = await env.prisma.clanEventDiscord.findUnique({ where: { eventId } });
  if (!d || d.status === 'DELETED' || d.status === 'ERROR') return { ok: false, wait: false, code: 'not_published' };
  if (d.status === 'PENDING' && !d.messageId) return { ok: false, wait: true, code: 'not_yet_published' };
  const c = await getCtx();
  const check = checkPublishTarget(c, d.channelId, { targetRoleIds: roleIds, mentionRoleId: null });
  if (!check.ok) return { ok: false, wait: false, code: check.code };
  return { ok: true, channelId: d.channelId };
}

// ------------------------------------------------------------------ avis

export async function processEventNotices(env: SyncEnv, limit = 10): Promise<{ processed: number }> {
  const getCtx = makeCtxLoader(env);
  let processed = 0;
  for (let i = 0; i < limit; i++) {
    const now = env.now();
    const lockFree = [{ lockedUntil: null }, { lockedUntil: { lt: now } }];
    const cand = await env.prisma.clanEventNotice.findFirst({
      where: { status: 'PENDING', nextAttemptAt: { lte: now }, OR: lockFree },
      orderBy: { nextAttemptAt: 'asc' },
    });
    if (!cand) break;
    const claim = await env.prisma.clanEventNotice.updateMany({
      where: { id: cand.id, status: 'PENDING', OR: lockFree },
      data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    if (claim.count !== 1) continue;
    processed++;
    const table: JobTable = {
      label: 'notice',
      start: async (j, n) =>
        void (await env.prisma.clanEventNotice.update({
          where: { id: j.id },
          data: { attempts: { increment: 1 }, sendStartedAt: j.sendStartedAt ?? n },
        })),
      sent: async (j, messageId, n) =>
        void (await env.prisma.clanEventNotice.updateMany({
          where: { id: j.id, status: 'PENDING' },
          data: { status: 'SENT', sentAt: n, messageId, lockedUntil: null, lastError: null },
        })),
      retry: async (j, next, attempts) =>
        void (await env.prisma.clanEventNotice.update({
          where: { id: j.id },
          data: { attempts, nextAttemptAt: next, lockedUntil: null, lastError: 'discord_unavailable' },
        })),
      final: async (j, status, code) =>
        void (await env.prisma.clanEventNotice.update({ where: { id: j.id }, data: { status, lastError: code, lockedUntil: null } })),
    };
    try {
      const ev = await env.prisma.clanEvent.findUnique({ where: { id: cand.eventId }, include: { roles: true } });
      if (!ev) {
        await table.final(cand, 'SKIPPED', 'event_missing');
        continue;
      }
      const target = await targetChannel(
        env,
        getCtx,
        ev.id,
        ev.roles.map((r) => r.roleId),
      );
      if (!target.ok) {
        if (target.wait && env.now().getTime() - cand.createdAt.getTime() < 10 * 60_000)
          await env.prisma.clanEventNotice.update({
            where: { id: cand.id },
            data: { lockedUntil: null, nextAttemptAt: new Date(env.now().getTime() + 30_000) },
          });
        else await table.final(cand, 'SKIPPED', target.code);
        continue;
      }
      const s = cand.summary as Record<string, unknown>;
      const body = buildEventNotice({
        title: ev.title,
        kind: cand.kind,
        startsAt: ev.startsAt,
        previousStartsAt: typeof s.previousStartsAt === 'string' ? new Date(s.previousStartsAt) : null,
        capacity: ev.capacity,
        previousCapacity: typeof s.previousCapacity === 'number' ? s.previousCapacity : null,
        changed: Array.isArray(s.changed) ? s.changed.filter((x): x is string => typeof x === 'string') : [],
        durationMinutes: ev.durationMinutes,
        userIds: await audienceOf(env, ev.id),
        link: env.siteUrl ? `${env.siteUrl}/operations` : null,
      });
      await deliver(env, table, cand, ev.id, () => env.discord.createMessage(target.channelId, body, cand.nonce));
    } catch (error) {
      if (error instanceof DiscordUnavailableError) {
        await env.prisma.clanEventNotice
          .update({ where: { id: cand.id }, data: { lockedUntil: null, nextAttemptAt: new Date(env.now().getTime() + 30_000) } })
          .catch(() => undefined);
      } else {
        env.logger?.error('Avis d’opération : erreur inattendue', { error });
        await table.final(cand, 'ERROR', 'unknown').catch(() => undefined);
      }
    }
  }
  return { processed };
}

// ------------------------------------------------------------------ rappels

export async function processEventReminders(env: SyncEnv, limit = 10): Promise<{ processed: number }> {
  const getCtx = makeCtxLoader(env);
  let processed = 0;
  for (let i = 0; i < limit; i++) {
    const now = env.now();
    const lockFree = [{ lockedUntil: null }, { lockedUntil: { lt: now } }];
    const cand = await env.prisma.clanEventReminder.findFirst({
      where: { status: 'PENDING', dueAt: { lte: now }, nextAttemptAt: { lte: now }, OR: lockFree },
      orderBy: { dueAt: 'asc' },
    });
    if (!cand) break;
    const claim = await env.prisma.clanEventReminder.updateMany({
      where: { id: cand.id, status: 'PENDING', OR: lockFree },
      data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    if (claim.count !== 1) continue;
    processed++;
    const table: JobTable = {
      label: 'reminder',
      start: async (j, n) =>
        void (await env.prisma.clanEventReminder.update({
          where: { id: j.id },
          data: { attempts: { increment: 1 }, sendStartedAt: j.sendStartedAt ?? n },
        })),
      sent: async (j, messageId, n) =>
        void (await env.prisma.clanEventReminder.updateMany({
          where: { id: j.id, status: 'PENDING' },
          data: { status: 'SENT', sentAt: n, messageId, lockedUntil: null, lastError: null },
        })),
      retry: async (j, next, attempts) =>
        void (await env.prisma.clanEventReminder.update({
          where: { id: j.id },
          data: { attempts, nextAttemptAt: next, lockedUntil: null, lastError: 'discord_unavailable' },
        })),
      final: async (j, status, code) =>
        void (await env.prisma.clanEventReminder.update({ where: { id: j.id }, data: { status, lastError: code, lockedUntil: null } })),
    };
    try {
      const ev = await env.prisma.clanEvent.findUnique({ where: { id: cand.eventId }, include: { roles: true } });
      // Opération annulée, commencée, ou rappel trop en retard : on l'abandonne (un rappel tardif serait trompeur).
      if (ev?.status !== 'OPEN' || (ev.startsAt <= now && cand.offsetMinutes !== 0)) {
        await table.final(cand, 'SKIPPED', 'event_closed');
        continue;
      }
      if (now.getTime() - cand.dueAt.getTime() > REMINDER_GRACE_MS && cand.attempts === 0) {
        await table.final(cand, 'SKIPPED', 'late');
        continue;
      }
      const target = await targetChannel(
        env,
        getCtx,
        ev.id,
        ev.roles.map((r) => r.roleId),
      );
      if (!target.ok) {
        if (target.wait)
          await env.prisma.clanEventReminder.update({
            where: { id: cand.id },
            data: { lockedUntil: null, nextAttemptAt: new Date(now.getTime() + 30_000) },
          });
        else await table.final(cand, 'SKIPPED', target.code);
        continue;
      }
      const body = buildEventReminder({
        title: ev.title,
        startsAt: ev.startsAt,
        userIds: await audienceOf(env, ev.id),
        link: env.siteUrl ? `${env.siteUrl}/operations` : null,
        atStart: cand.offsetMinutes === 0,
      });
      await deliver(env, table, cand, ev.id, () => env.discord.createMessage(target.channelId, body, cand.nonce));
    } catch (error) {
      if (error instanceof DiscordUnavailableError) {
        await env.prisma.clanEventReminder
          .update({ where: { id: cand.id }, data: { lockedUntil: null, nextAttemptAt: new Date(env.now().getTime() + 30_000) } })
          .catch(() => undefined);
      } else {
        env.logger?.error('Rappel d’opération : erreur inattendue', { error });
        await table.final(cand, 'ERROR', 'unknown').catch(() => undefined);
      }
    }
  }
  return { processed };
}
