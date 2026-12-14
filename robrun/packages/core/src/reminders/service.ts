import { randomBytes } from 'node:crypto';
import type { PrismaClient, ReminderSettings, User } from '@robrun/db';
import { resolveAccess, type AccessSettings } from '../access/resolve';
import { writeAudit } from '../audit';
import { DiscordApiError, DiscordUnavailableError, type DiscordClient } from '../discord/client';
import type { Logger } from '../logger';
import { buildReminderMessage, validateReminderText } from './message';

/**
 * Rappels privés (phase 11) aux membres qui n'ont jamais utilisé le site. Le site met les rappels en file (jamais d'appel Discord),
 * le bot les envoie un par un. Tout envoi revérifie : le membre (toujours sur le serveur, ni robot, ni jamais connecté, pas de refus),
 * l'autorisation de l'acteur EN DIRECT (permission `reminders.manage`) et l'état de l'envoi automatique.
 * Rien ici ne touche à une donnée financière ; aucun message privé n'est envoyé hors de cette file.
 */
export const REMINDER_PERMISSION = 'reminders.manage' as const;
export const MAX_BATCH = 25;
export const MAX_MANUAL_PER_DAY = 60;
export const AUTO_PER_CYCLE = 5;
export const AUTO_PER_DAY = 20;
export const SEND_PER_CYCLE = 8;
export const SEND_SPACING_MS = 1500;
const LOCK_MS = 5 * 60_000;
const MAX_ATTEMPTS = 3;
const DAY = 86_400_000;

export interface ReminderEnv {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  ownerDiscordIds: readonly string[];
  access: AccessSettings;
  siteUrl: string | null;
  now: () => Date;
  logger?: Logger;
  sleep?: (ms: number) => Promise<void>;
}

export interface ReminderActor {
  userId: string;
  discordId: string;
  username: string;
  ip?: string | null;
}

export type CandidateState = 'eligible' | 'too_soon' | 'max_reached' | 'dm_closed' | 'pending';
export interface ReminderCandidate {
  id: string;
  name: string;
  roles: string[];
  seniorityDays: number;
  state: CandidateState;
  sentCount: number;
  lastSentAt: string | null;
}
export interface ReminderOverview {
  settings: SettingsDto;
  /** Membres concernés (jamais connectés, hors robots, hors refus) — tous états confondus. */
  total: number;
  eligible: number;
  optedOut: number;
  members: ReminderCandidate[];
}
export interface SettingsDto {
  autoEnabled: boolean;
  minIntervalDays: number;
  maxReminders: number;
  graceDays: number;
  customMessage: string | null;
}

export const REMINDER_DEFAULTS: SettingsDto = {
  autoEnabled: false,
  minIntervalDays: 7,
  maxReminders: 3,
  graceDays: 7,
  customMessage: null,
};

const toDto = (s: ReminderSettings | null): SettingsDto =>
  s
    ? {
        autoEnabled: s.autoEnabled,
        minIntervalDays: s.minIntervalDays,
        maxReminders: s.maxReminders,
        graceDays: s.graceDays,
        customMessage: s.customMessage,
      }
    : REMINDER_DEFAULTS;

export async function getReminderSettings(prisma: PrismaClient): Promise<ReminderSettings | null> {
  return prisma.reminderSettings.findUnique({ where: { id: 'default' } });
}

export const displayName = (u: { username: string; globalName: string | null }) =>
  u.globalName?.trim() ? u.globalName.trim() : u.username;

interface Stat {
  sent: number;
  lastSentAt: Date | null;
  open: boolean;
  closed: boolean;
}

async function statsFor(prisma: PrismaClient, userIds: string[]): Promise<Map<string, Stat>> {
  const out = new Map<string, Stat>();
  if (userIds.length === 0) return out;
  const rows = await prisma.reminderDelivery.findMany({
    where: { userId: { in: userIds } },
    orderBy: { createdAt: 'asc' },
    select: { userId: true, status: true, errorCode: true, sentAt: true },
  });
  for (const r of rows) {
    const s = out.get(r.userId) ?? { sent: 0, lastSentAt: null, open: false, closed: false };
    if (r.status === 'SENT') {
      s.sent += 1;
      s.lastSentAt = r.sentAt;
      s.closed = false;
    }
    if (r.status === 'FAILED' && (r.errorCode === 'dm_closed' || r.errorCode === 'user_not_found' || r.errorCode === 'rejected'))
      s.closed = true;
    if (r.status === 'PENDING' || r.status === 'SENDING') s.open = true;
    out.set(r.userId, s);
  }
  return out;
}

function stateOf(s: Stat | undefined, settings: SettingsDto, now: Date): CandidateState {
  if (s?.open) return 'pending';
  if (s?.closed) return 'dm_closed';
  if (s && s.sent >= settings.maxReminders) return 'max_reached';
  if (s?.lastSentAt && now.getTime() - s.lastSentAt.getTime() < settings.minIntervalDays * DAY) return 'too_soon';
  return 'eligible';
}

const concerned = (graceDays: number, now: Date) => {
  const before = new Date(now.getTime() - graceDays * DAY);
  return {
    inGuild: true,
    isBot: false,
    firstLoginAt: null,
    OR: [{ joinedGuildAt: { lt: before } }, { joinedGuildAt: null, createdAt: { lt: before } }],
  };
};

/** Liste des membres concernés avec leur état (lecture seule, noms limités à ce qu'un responsable des rappels doit voir). */
export async function reminderOverview(prisma: PrismaClient, now: Date): Promise<ReminderOverview> {
  const settings = toDto(await getReminderSettings(prisma));
  const optOuts = new Set((await prisma.reminderOptOut.findMany({ select: { userId: true } })).map((o) => o.userId));
  const users = (
    await prisma.user.findMany({
      where: concerned(settings.graceDays, now),
      orderBy: { createdAt: 'asc' },
      take: 500,
      select: { id: true, username: true, globalName: true, roleIds: true, joinedGuildAt: true, createdAt: true },
    })
  ).filter((u) => !optOuts.has(u.id));
  const stats = await statsFor(
    prisma,
    users.map((u) => u.id),
  );
  const roleIds = [...new Set(users.flatMap((u) => u.roleIds))];
  const roles = roleIds.length
    ? await prisma.discordRole.findMany({
        where: { id: { in: roleIds }, deletedAt: null },
        select: { id: true, name: true, position: true },
      })
    : [];
  const byId = new Map(roles.map((r) => [r.id, r]));
  const members = users.map<ReminderCandidate>((u) => {
    const s = stats.get(u.id);
    const since = u.joinedGuildAt ?? u.createdAt;
    return {
      id: u.id,
      name: displayName(u),
      roles: u.roleIds
        .map((r) => byId.get(r))
        .filter((r): r is NonNullable<typeof r> => !!r)
        .sort((a, b) => b.position - a.position)
        .slice(0, 2)
        .map((r) => r.name),
      seniorityDays: Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY)),
      state: stateOf(s, settings, now),
      sentCount: s?.sent ?? 0,
      lastSentAt: s?.lastSentAt?.toISOString() ?? null,
    };
  });
  return {
    settings,
    total: members.length,
    eligible: members.filter((m) => m.state === 'eligible').length,
    optedOut: optOuts.size,
    members,
  };
}

export type EnqueueResult =
  | { ok: true; batchId: string; queued: number; skipped: number }
  | { ok: false; code: 'empty' | 'too_many' | 'daily_limit' | 'count_mismatch' };

const newNonce = () => randomBytes(12).toString('hex'); // 24 caractères : Discord n'en accepte pas plus de 25

async function enqueue(
  prisma: PrismaClient,
  now: Date,
  kind: 'MANUAL' | 'AUTO',
  actorUserId: string | null,
  userIds: string[],
  trace: { discordId: string | null; username: string | null; ip: string | null },
  dailyMax: number,
): Promise<{ batchId: string; queued: number; skipped: number } | 'daily_limit'> {
  const batchId = randomBytes(8).toString('hex');
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('reminders-queue', 0))`;
    // Plafond quotidien relu SOUS le verrou, pour les envois manuels comme automatiques : deux instances du bot ne peuvent plus le dépasser.
    let candidates = userIds;
    const today = await tx.reminderDelivery.count({
      where: { kind, createdAt: { gt: new Date(now.getTime() - DAY) }, status: { not: 'CANCELLED' } },
    });
    if (kind === 'MANUAL' && today + userIds.length > dailyMax) return 'daily_limit' as const;
    if (kind === 'AUTO') {
      const room = Math.min(AUTO_PER_CYCLE, dailyMax - today);
      if (room <= 0) return 'daily_limit' as const;
      candidates = userIds.slice(0, room);
    }
    const settings = toDto(await tx.reminderSettings.findUnique({ where: { id: 'default' } }));
    const optOuts = new Set(
      (await tx.reminderOptOut.findMany({ where: { userId: { in: candidates } }, select: { userId: true } })).map((o) => o.userId),
    );
    const users = await tx.user.findMany({
      where: { id: { in: candidates }, ...concerned(settings.graceDays, now) },
      select: { id: true },
    });
    const stats = await statsFor(
      tx as unknown as PrismaClient,
      users.map((u) => u.id),
    );
    let queued = 0;
    for (const u of users) {
      if (optOuts.has(u.id) || stateOf(stats.get(u.id), settings, now) !== 'eligible') continue;
      await tx.reminderDelivery.create({ data: { userId: u.id, kind, status: 'PENDING', batchId, actorUserId, nonce: newNonce() } });
      queued += 1;
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: kind === 'MANUAL' ? 'reminders.queued' : 'reminders.auto_queued',
      targetType: 'reminders',
      targetId: batchId,
      details: { requested: userIds.length, queued },
      ...(trace.discordId ? { actorDiscordId: trace.discordId } : {}),
      ...(trace.username ? { actorName: trace.username } : {}),
      ip: trace.ip,
    });
    return { batchId, queued, skipped: userIds.length - queued };
  });
}

/** Met en file des rappels manuels. Le nombre confirmé par l'interface doit être celui des destinataires sélectionnés. */
export async function enqueueReminders(
  env: Pick<ReminderEnv, 'prisma' | 'now'>,
  actor: ReminderActor,
  userIds: string[],
  confirmCount: number,
): Promise<EnqueueResult> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return { ok: false, code: 'empty' };
  if (ids.length > MAX_BATCH) return { ok: false, code: 'too_many' };
  if (confirmCount !== ids.length) return { ok: false, code: 'count_mismatch' };
  const now = env.now();
  const today = await env.prisma.reminderDelivery.count({
    where: { kind: 'MANUAL', createdAt: { gt: new Date(now.getTime() - DAY) }, status: { not: 'CANCELLED' } },
  });
  if (today + ids.length > MAX_MANUAL_PER_DAY) return { ok: false, code: 'daily_limit' };
  const r = await enqueue(
    env.prisma,
    now,
    'MANUAL',
    actor.userId,
    ids,
    { discordId: actor.discordId, username: actor.username, ip: actor.ip ?? null },
    MAX_MANUAL_PER_DAY,
  );
  if (r === 'daily_limit') return { ok: false, code: 'daily_limit' };
  return { ok: true, ...r };
}

/** Envoi automatique : si activé, met en file quelques rappels par cycle (plafond quotidien), jamais deux fois le même membre. */
export async function planAutoReminders(env: Pick<ReminderEnv, 'prisma' | 'now'>): Promise<number> {
  const row = await getReminderSettings(env.prisma);
  if (!row?.autoEnabled || !row.autoEnabledById) return 0;
  const now = env.now();
  // Si l'administrateur qui a activé l'envoi automatique n'a plus le droit, on n'en re-crée pas à chaque cycle : il faut réenregistrer les réglages.
  const refused = await env.prisma.reminderDelivery.count({
    where: { kind: 'AUTO', status: 'CANCELLED', errorCode: 'actor_not_authorized', createdAt: { gt: row.updatedAt } },
  });
  if (refused > 0) return 0;
  const today = await env.prisma.reminderDelivery.count({
    where: { kind: 'AUTO', createdAt: { gt: new Date(now.getTime() - DAY) }, status: { not: 'CANCELLED' } },
  });
  const room = Math.min(AUTO_PER_CYCLE, AUTO_PER_DAY - today);
  if (room <= 0) return 0;
  const overview = await reminderOverview(env.prisma, now);
  const ids = overview.members
    .filter((m) => m.state === 'eligible')
    .slice(0, room)
    .map((m) => m.id);
  if (ids.length === 0) return 0;
  const activator = await env.prisma.user.findUnique({ where: { id: row.autoEnabledById }, select: { discordId: true, username: true } });
  const r = await enqueue(
    env.prisma,
    now,
    'AUTO',
    row.autoEnabledById,
    ids,
    { discordId: activator?.discordId ?? null, username: activator?.username ?? null, ip: null },
    AUTO_PER_DAY,
  );
  return r === 'daily_limit' ? 0 : r.queued;
}

export type ReminderSettingsPatch = Partial<SettingsDto>;
export type SaveSettingsResult = { ok: true; settings: SettingsDto } | { ok: false; code: 'invalid'; message: string };

export async function saveReminderSettings(
  prisma: PrismaClient,
  actor: ReminderActor,
  patch: ReminderSettingsPatch,
  now: Date,
): Promise<SaveSettingsResult> {
  const int = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
  if (patch.minIntervalDays !== undefined && !int(patch.minIntervalDays, 1, 90))
    return { ok: false, code: 'invalid', message: 'Le délai entre deux rappels doit être de 1 à 90 jours.' };
  if (patch.maxReminders !== undefined && !int(patch.maxReminders, 1, 10))
    return { ok: false, code: 'invalid', message: 'Le nombre maximal de rappels doit être de 1 à 10.' };
  if (patch.graceDays !== undefined && !int(patch.graceDays, 0, 365))
    return { ok: false, code: 'invalid', message: 'Le délai d’accueil doit être de 0 à 365 jours.' };
  if (typeof patch.customMessage === 'string') {
    const bad = validateReminderText(patch.customMessage);
    if (bad) return { ok: false, code: 'invalid', message: bad };
  }
  void now;
  const data = {
    ...(patch.autoEnabled === undefined
      ? {}
      : { autoEnabled: patch.autoEnabled, autoEnabledById: patch.autoEnabled ? actor.userId : null }),
    ...(patch.minIntervalDays === undefined ? {} : { minIntervalDays: patch.minIntervalDays }),
    ...(patch.maxReminders === undefined ? {} : { maxReminders: patch.maxReminders }),
    ...(patch.graceDays === undefined ? {} : { graceDays: patch.graceDays }),
    ...(patch.customMessage === undefined ? {} : { customMessage: patch.customMessage?.trim() ? patch.customMessage.trim() : null }),
    updatedById: actor.userId,
  };
  const saved = await prisma.$transaction(async (tx) => {
    const row = await tx.reminderSettings.upsert({ where: { id: 'default' }, create: { id: 'default', ...data }, update: data });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'reminders.settings_updated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'reminders',
      targetId: 'default',
      // Noms de champs seulement : jamais le texte du message.
      details: { fields: Object.keys(patch) },
      ip: actor.ip ?? null,
    });
    return row;
  });
  return { ok: true, settings: toDto(saved) };
}

export interface ReminderHistoryItem {
  id: string;
  name: string;
  kind: string;
  status: string;
  errorCode: string | null;
  createdAt: string;
  sentAt: string | null;
  actorName: string | null;
}

export async function reminderHistory(prisma: PrismaClient, limit = 60): Promise<ReminderHistoryItem[]> {
  const rows = await prisma.reminderDelivery.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(limit, 200) });
  const ids = [...new Set(rows.flatMap((r) => [r.userId, r.actorUserId].filter((x): x is string => !!x)))];
  const users = new Map(
    (await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, globalName: true } })).map((u) => [
      u.id,
      u,
    ]),
  );
  return rows.map((r) => ({
    id: r.id,
    name: users.has(r.userId) ? displayName(users.get(r.userId)!) : 'Membre',
    kind: r.kind,
    status: r.status,
    errorCode: r.errorCode,
    createdAt: r.createdAt.toISOString(),
    sentAt: r.sentAt?.toISOString() ?? null,
    actorName: r.actorUserId && users.has(r.actorUserId) ? displayName(users.get(r.actorUserId)!) : null,
  }));
}

/** Bouton « Ne plus recevoir de rappels » : le membre n'est plus jamais rappelé ; ses rappels en attente sont annulés. */
export async function optOutOfReminders(prisma: PrismaClient, discordId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { discordId }, select: { id: true, username: true } });
  if (!user) return false;
  await prisma.$transaction(async (tx) => {
    await tx.reminderOptOut.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
    await tx.reminderDelivery.updateMany({
      where: { userId: user.id, status: { in: ['PENDING'] } },
      data: { status: 'CANCELLED', errorCode: 'opted_out' },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'reminders.opt_out',
      actorDiscordId: discordId,
      actorName: user.username,
      targetType: 'user',
      targetId: user.id,
    });
  });
  return true;
}

/** Aperçu fidèle du message envoyé (pseudo d'exemple fourni par l'appelant). */
export function previewReminder(
  settings: SettingsDto,
  siteName: string,
  siteUrl: string | null,
  sampleName: string,
  customOverride?: string | null,
) {
  return buildReminderMessage({
    name: sampleName,
    siteName,
    siteUrl,
    custom: customOverride === undefined ? settings.customMessage : customOverride,
  });
}

// ------------------------------------------------------------------------------------------------------------ envoi

const sleepDefault = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function actorMayRemind(env: ReminderEnv, actorUserId: string | null): Promise<'yes' | 'no' | 'retry'> {
  if (!actorUserId) return 'no';
  const access = await resolveAccess(
    {
      prisma: env.prisma,
      discord: env.discord,
      guildId: env.guildId,
      ownerDiscordIds: env.ownerDiscordIds,
      ...(env.logger ? { logger: env.logger } : {}),
      now: env.now,
    },
    actorUserId,
    { maxAgeSeconds: 0 },
  );
  if (access.status === 'unverifiable') return 'retry';
  if (access.status !== 'ok') return 'no';
  return access.permissions.has(REMINDER_PERMISSION) && access.permissions.has('admin.access') && access.permissions.has('members.view')
    ? 'yes'
    : 'no';
}

/** Le message portant le repère de ce rappel est-il déjà dans la conversation privée (écrit par le bot, pas par le membre) ? */
async function alreadyDelivered(env: ReminderEnv, channelId: string, memberDiscordId: string, nonce: string): Promise<boolean> {
  try {
    const recent = await env.discord.listRecentMessages(channelId, 50);
    const marker = `Rappel n° ${nonce.slice(0, 8)}`;
    return recent.some((m) => m.authorId !== memberDiscordId && m.footers.some((f) => f.endsWith(marker)));
  } catch (error) {
    if (error instanceof DiscordApiError && (error.status === 403 || error.status === 404)) return false;
    throw error;
  }
}

/** Traite la file : au plus `SEND_PER_CYCLE` messages privés, espacés, un par membre. Retourne le nombre d'envois réussis. */
export async function processReminderQueue(env: ReminderEnv): Promise<number> {
  const now = env.now();
  const sleep = env.sleep ?? sleepDefault;
  await env.prisma.reminderDelivery.updateMany({
    where: { status: 'SENDING', lockedUntil: { lt: now } },
    data: { status: 'PENDING', lockedUntil: null },
  });
  const due = await env.prisma.reminderDelivery.findMany({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    take: SEND_PER_CYCLE,
  });
  if (due.length === 0) return 0;
  const settingsRow = await getReminderSettings(env.prisma);
  const site =
    (await env.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } }))?.displayName ?? 'ROB RUN';
  let sent = 0;
  for (const row of due) {
    const claim = await env.prisma.reminderDelivery.updateMany({
      where: { id: row.id, status: 'PENDING' },
      data: { status: 'SENDING', lockedUntil: new Date(now.getTime() + LOCK_MS), attempts: { increment: 1 } },
    });
    if (claim.count !== 1) continue;
    const finish = (status: 'SENT' | 'FAILED' | 'CANCELLED' | 'PENDING', errorCode: string | null = null) =>
      env.prisma.reminderDelivery.update({
        where: { id: row.id },
        data: { status, errorCode, lockedUntil: null, ...(status === 'SENT' ? { sentAt: env.now() } : {}) },
      });
    try {
      const user: User | null = await env.prisma.user.findUnique({ where: { id: row.userId } });
      const optedOut = user ? !!(await env.prisma.reminderOptOut.findUnique({ where: { userId: user.id } })) : false;
      if (!user?.inGuild || user.isBot || user.firstLoginAt !== null) {
        await finish('CANCELLED', 'not_eligible');
        continue;
      }
      if (optedOut) {
        await finish('CANCELLED', 'opted_out');
        continue;
      }
      if (row.kind === 'AUTO' && !settingsRow?.autoEnabled) {
        await finish('CANCELLED', 'auto_disabled');
        continue;
      }
      const who = await actorMayRemind(env, row.kind === 'AUTO' ? (settingsRow?.autoEnabledById ?? null) : row.actorUserId);
      if (who === 'no') {
        await finish('CANCELLED', 'actor_not_authorized');
        continue;
      }
      if (who === 'retry') {
        await finish(
          row.attempts + 1 >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
          row.attempts + 1 >= MAX_ATTEMPTS ? 'discord_unavailable' : null,
        );
        continue;
      }
      const body = buildReminderMessage({
        name: displayName(user),
        siteName: site,
        siteUrl: env.siteUrl,
        custom: settingsRow?.customMessage,
        footerNumber: row.nonce.slice(0, 8),
      });
      const channel = await env.discord.createDmChannel(user.discordId);
      // Reprise après un plantage, une coupure ou un redémarrage (la ligne a déjà été réservée une fois) : si le message est déjà
      // dans la conversation, on le constate au lieu de le renvoyer. Au-delà de 50 messages récents, ou si l'historique est
      // illisible, seul le nonce de Discord protège (voir docs/RAPPORT-PHASE-11-1.md).
      if (row.attempts > 0 && (await alreadyDelivered(env, channel.id, user.discordId, row.nonce))) {
        env.logger?.warn('Rappel privé : message déjà présent dans la conversation, aucun nouvel envoi');
        await finish('SENT');
        continue;
      }
      await env.discord.createMessage(channel.id, body, row.nonce);
      await finish('SENT');
      sent += 1;
      await sleep(SEND_SPACING_MS);
    } catch (error) {
      if (error instanceof DiscordApiError && error.status === 403 && error.discordCode === 50007) await finish('FAILED', 'dm_closed');
      else if (error instanceof DiscordApiError && error.status === 404) await finish('FAILED', 'user_not_found');
      else if (error instanceof DiscordApiError && error.status >= 400 && error.status < 500 && error.status !== 429)
        await finish('FAILED', 'rejected');
      else if (error instanceof DiscordUnavailableError || error instanceof DiscordApiError)
        await finish(
          row.attempts + 1 >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
          row.attempts + 1 >= MAX_ATTEMPTS ? 'discord_unavailable' : null,
        );
      else {
        env.logger?.error('Rappel privé : échec inattendu', { error });
        await finish('FAILED', 'error');
      }
    }
  }
  return sent;
}
