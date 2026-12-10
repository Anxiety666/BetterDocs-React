import type { Db, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { isSnowflake } from '../discord/snowflake';
import { cancelEvent, createEvent, endOf, eventPhase, requestDiscordRefresh, updateEvent } from '../events/service';
import type { EventActor, EventCtx, EventPhase } from '../events/service';
import { REMINDER_OFFSETS } from '../events/constants';
import type { PermissionKey } from '../permissions';
import { cleanText } from '../text';
import {
  DEPARTURE_DEFAULT_OFFSETS,
  DEPARTURE_MESSAGE_MAX,
  DEPARTURE_SERVER_MAX,
  DEPARTURE_TITLE,
  REGION_LABELS,
  WIPE_REGIONS,
  type WipeRegion,
} from './constants';

/**
 * Planification du départ collectif. S'appuie sur les opérations du clan (inscriptions, rappels, synchronisation Discord) : un départ
 * = une `ClanEvent` + une ligne `WipeDeparture` (serveur, région, message, rôle). Aucun accès aux finances, sessions ou rôles.
 * Droit requis : `departures.plan` (sensible, jamais accordé automatiquement), recalculé à chaque appel par l'appelant.
 */
type Perms = ReadonlySet<PermissionKey>;

export interface DepartureInput {
  startsAt: Date;
  serverName: string | null;
  region: WipeRegion;
  message: string;
  mentionRoleId: string | null;
}
export interface DepartureIssue {
  field: string;
  message: string;
}
export interface DepartureDto {
  eventId: string;
  startsAt: string;
  serverName: string | null;
  region: WipeRegion;
  regionLabel: string;
  message: string;
  mentionRoleId: string | null;
  status: 'SCHEDULED' | 'CANCELLED' | 'DONE';
  phase: EventPhase;
  organizerName: string;
  version: number;
  counts: { present: number; absent: number; maybe: number };
  discordStatus: string | null;
}
export type DepartureCode =
  'forbidden' | 'invalid' | 'duplicate' | 'not_found' | 'conflict' | 'started' | 'cancelled' | 'organizer_unknown';
export type DepartureResult =
  { ok: true; departure: DepartureDto } | { ok: false; code: DepartureCode; issues?: DepartureIssue[]; current?: DepartureDto };

export interface DepartureCtx {
  perms: Perms;
  guildId: string | null;
  /** Salon de publication (déjà contrôlé par l'appelant), ou `null`. */
  discordChannelId?: string | null;
}

export const canPlanDeparture = (perms: Perms) => perms.has('departures.plan');

/** Droits internes prêtés au service d'opérations : l'accès au départ est déjà contrôlé par `departures.plan`. */
const eventCtx = (ctx: DepartureCtx): EventCtx => ({
  perms: new Set<PermissionKey>([...ctx.perms, 'events.create', 'events.update']),
  guildId: ctx.guildId,
  discordChannelId: ctx.discordChannelId ?? null,
});

export function validateDepartureInput(
  raw: Partial<Omit<DepartureInput, 'startsAt'>> & { startsAt?: Date },
  now: Date,
  opts: { partial: boolean },
): { ok: true; value: Partial<DepartureInput> } | { ok: false; issues: DepartureIssue[] } {
  const issues: DepartureIssue[] = [];
  const v: Partial<DepartureInput> = {};
  if (raw.startsAt !== undefined) {
    if (Number.isNaN(raw.startsAt.getTime())) issues.push({ field: 'startsAt', message: 'Date ou heure invalide.' });
    else if (raw.startsAt.getTime() <= now.getTime()) issues.push({ field: 'startsAt', message: 'Le départ doit être dans le futur.' });
    else if (raw.startsAt.getTime() > now.getTime() + 366 * 86_400_000)
      issues.push({ field: 'startsAt', message: 'Le départ doit avoir lieu dans moins d’un an.' });
    else v.startsAt = raw.startsAt;
  } else if (!opts.partial) issues.push({ field: 'startsAt', message: 'La date et l’heure sont obligatoires.' });
  if (raw.serverName !== undefined) {
    const s = raw.serverName === null ? '' : cleanText(raw.serverName).trim();
    if ([...s].length > DEPARTURE_SERVER_MAX)
      issues.push({ field: 'serverName', message: `Serveur : ${DEPARTURE_SERVER_MAX} caractères au plus.` });
    else v.serverName = s === '' ? null : s;
  }
  if (raw.region !== undefined) {
    if (!(WIPE_REGIONS as readonly string[]).includes(raw.region)) issues.push({ field: 'region', message: 'Région inconnue.' });
    else v.region = raw.region;
  }
  if (raw.message !== undefined) {
    const m = cleanText(raw.message).trim();
    if ([...m].length > DEPARTURE_MESSAGE_MAX)
      issues.push({ field: 'message', message: `Message : ${DEPARTURE_MESSAGE_MAX} caractères au plus.` });
    else v.message = m;
  }
  if (raw.mentionRoleId !== undefined) {
    if (raw.mentionRoleId !== null && !isSnowflake(raw.mentionRoleId)) issues.push({ field: 'mentionRoleId', message: 'Rôle invalide.' });
    else v.mentionRoleId = raw.mentionRoleId;
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: v };
}

// ------------------------------------------------------------------ réglages

export interface WipeSettingsView {
  channelId: string | null;
  reminderOffsets: number[];
}

export async function getWipeSettings(db: Db): Promise<WipeSettingsView> {
  const row = await db.wipeSettings.findUnique({ where: { id: 'wipe' } });
  return {
    channelId: row?.channelId && isSnowflake(row.channelId) ? row.channelId : null,
    reminderOffsets: row
      ? row.reminderOffsets.filter((n) => (REMINDER_OFFSETS as readonly number[]).includes(n)).sort((a, b) => b - a)
      : [...DEPARTURE_DEFAULT_OFFSETS],
  };
}

export function validateWipeOffsets(offsets: readonly number[]): number[] | null {
  const o = [...new Set(offsets)];
  return o.every((n) => (REMINDER_OFFSETS as readonly number[]).includes(n)) ? o.sort((a, b) => b - a) : null;
}

export async function setWipeSettings(
  prisma: PrismaClient,
  actor: EventActor,
  next: { channelId?: string | null; reminderOffsets?: number[] },
  now: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const data = { updatedBy: actor.username.slice(0, 100), updatedAt: now };
    const patch = {
      ...data,
      ...(next.channelId !== undefined ? { channelId: next.channelId } : {}),
      ...(next.reminderOffsets !== undefined ? { reminderOffsets: { set: next.reminderOffsets } } : {}),
    };
    await tx.wipeSettings.upsert({
      where: { id: 'wipe' },
      update: patch,
      create: {
        id: 'wipe',
        channelId: next.channelId ?? null,
        reminderOffsets: next.reminderOffsets ?? [...DEPARTURE_DEFAULT_OFFSETS],
        ...data,
      },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'departure.settings_updated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'departure_settings',
      targetId: 'wipe',
      details: { channel: next.channelId !== undefined, reminders: next.reminderOffsets !== undefined },
      ip: actor.ip ?? null,
    });
  });
}

// ------------------------------------------------------------------ lecture

const INCLUDE = { event: { include: { discord: { select: { status: true } } } } } as const;

async function toDto(db: Db, row: Awaited<ReturnType<typeof loadRows>>[number], now: Date): Promise<DepartureDto> {
  const counts = { present: 0, absent: 0, maybe: 0 };
  for (const g of await db.clanEventParticipation.groupBy({ by: ['response'], where: { eventId: row.eventId }, _count: { _all: true } })) {
    if (g.response === 'PRESENT') counts.present = g._count._all;
    else if (g.response === 'ABSENT') counts.absent = g._count._all;
    else counts.maybe = g._count._all;
  }
  const e = row.event;
  const region = (WIPE_REGIONS as readonly string[]).includes(row.region) ? (row.region as WipeRegion) : 'EU';
  return {
    eventId: row.eventId,
    startsAt: e.startsAt.toISOString(),
    serverName: row.serverName,
    region,
    regionLabel: REGION_LABELS[region],
    message: row.message,
    mentionRoleId: row.mentionRoleId,
    status: row.status as DepartureDto['status'],
    phase: eventPhase({ status: e.status, startsAt: e.startsAt, endsAt: endOf(e.startsAt, e.durationMinutes) }, now),
    organizerName: e.organizerName,
    version: e.version,
    counts,
    discordStatus: e.discord?.status ?? null,
  };
}

async function loadRows(db: Db, where: object, take: number) {
  return db.wipeDeparture.findMany({ where, include: INCLUDE, orderBy: { event: { startsAt: 'desc' } }, take });
}

/** Prochain départ planifié (non annulé, pas encore passé), ou `null`. */
export async function getNextDeparture(db: Db, now: Date): Promise<DepartureDto | null> {
  const rows = await loadRows(db, { status: 'SCHEDULED', event: { status: 'OPEN', startsAt: { gt: now } } }, 1);
  return rows[0] ? toDto(db, rows[0], now) : null;
}

export async function getDeparture(db: Db, eventId: string, now: Date): Promise<DepartureDto | null> {
  const rows = await loadRows(db, { eventId }, 1);
  return rows[0] ? toDto(db, rows[0], now) : null;
}

/** Historique des départs (récents d'abord). */
export async function listDepartureHistory(db: Db, now: Date, limit = 30): Promise<DepartureDto[]> {
  const rows = await loadRows(db, {}, Math.min(Math.max(limit, 1), 100));
  return Promise.all(rows.map((r) => toDto(db, r, now)));
}

// ------------------------------------------------------------------ écriture

/** Un départ SCHEDULED dont l'heure est passée est clos (DONE) : il libère la place pour le suivant. */
async function retirePast(tx: Db, now: Date): Promise<void> {
  await tx.wipeDeparture.updateMany({ where: { status: 'SCHEDULED', event: { startsAt: { lte: now } } }, data: { status: 'DONE' } });
  // Opération annulée par la route générique des opérations : le départ l'est aussi, sinon il bloquerait toute nouvelle planification.
  await tx.wipeDeparture.updateMany({ where: { status: 'SCHEDULED', event: { status: 'CANCELLED' } }, data: { status: 'CANCELLED' } });
}

export async function planDeparture(
  prisma: PrismaClient,
  actor: EventActor,
  input: DepartureInput,
  now: Date,
  ctx: DepartureCtx,
): Promise<DepartureResult> {
  if (!canPlanDeparture(ctx.perms)) return { ok: false, code: 'forbidden' };
  const checked = validateDepartureInput(input, now, { partial: false });
  if (!checked.ok) return { ok: false, code: 'invalid', issues: checked.issues };
  const duplicate = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('wipedeparture', 0))`;
    await retirePast(tx, now);
    return tx.wipeDeparture.count({ where: { status: 'SCHEDULED' } });
  });
  if (duplicate > 0) return { ok: false, code: 'duplicate' };
  const settings = await getWipeSettings(prisma);
  const created = await createEvent(
    prisma,
    actor,
    {
      title: DEPARTURE_TITLE,
      description: input.message,
      objective: '',
      startsAt: input.startsAt,
      durationMinutes: null,
      capacity: null,
      roleIds: [],
      reminderOffsets: settings.reminderOffsets,
    },
    now,
    eventCtx(ctx),
  );
  if (!created.ok) return { ok: false, code: created.code === 'invalid' ? 'invalid' : 'forbidden' };
  const id = created.event.id;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.wipeDeparture.create({
        data: {
          eventId: id,
          region: input.region,
          serverName: input.serverName,
          message: input.message,
          mentionRoleId: input.mentionRoleId,
        },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'departure.planned',
        actorDiscordId: actor.discordId,
        actorName: actor.username,
        targetType: 'event',
        targetId: id,
        details: { region: input.region, serverKnown: input.serverName !== null, notifyRole: input.mentionRoleId !== null },
        ip: actor.ip ?? null,
      });
    });
  } catch {
    // Course perdue contre un autre départ (index unique) : on retire l'opération créée entre-temps.
    await cancelEvent(prisma, actor, id, created.event.version, now, eventCtx(ctx)).catch(() => undefined);
    return { ok: false, code: 'duplicate' };
  }
  return { ok: true, departure: (await getDeparture(prisma, id, now))! };
}

export async function updateDeparture(
  prisma: PrismaClient,
  actor: EventActor,
  eventId: string,
  expectedVersion: number,
  patch: Partial<DepartureInput>,
  now: Date,
  ctx: DepartureCtx,
): Promise<DepartureResult> {
  if (!canPlanDeparture(ctx.perms)) return { ok: false, code: 'forbidden' };
  const checked = validateDepartureInput(patch, now, { partial: true });
  if (!checked.ok) return { ok: false, code: 'invalid', issues: checked.issues };
  const v = checked.value;
  if (Object.keys(v).length === 0)
    return { ok: false, code: 'invalid', issues: [{ field: 'form', message: 'Aucune modification demandée.' }] };
  const cur = await prisma.wipeDeparture.findUnique({ where: { eventId }, include: { event: true } });
  if (cur?.status !== 'SCHEDULED') return { ok: false, code: cur?.status === 'CANCELLED' ? 'cancelled' : 'not_found' };
  const eventPatch: { startsAt?: Date; description?: string } = {};
  if (v.startsAt && v.startsAt.getTime() !== cur.event.startsAt.getTime()) eventPatch.startsAt = v.startsAt;
  if (v.message !== undefined && v.message !== cur.event.description) eventPatch.description = v.message;
  if (Object.keys(eventPatch).length) {
    const r = await updateEvent(prisma, actor, eventId, expectedVersion, eventPatch, now, eventCtx(ctx));
    if (!r.ok) {
      if (r.code === 'conflict') return { ok: false, code: 'conflict', current: (await getDeparture(prisma, eventId, now))! };
      const code = r.code === 'started' || r.code === 'cancelled' ? r.code : r.code === 'not_found' ? 'not_found' : 'invalid';
      return { ok: false, code };
    }
  }
  const sidecar = {
    ...(v.serverName !== undefined ? { serverName: v.serverName } : {}),
    ...(v.region !== undefined ? { region: v.region } : {}),
    ...(v.message !== undefined ? { message: v.message } : {}),
    ...(v.mentionRoleId !== undefined ? { mentionRoleId: v.mentionRoleId } : {}),
  };
  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'clanevent:' + eventId}, 0))`;
    const ev = await tx.clanEvent.findUnique({ where: { id: eventId }, select: { version: true, startsAt: true, status: true } });
    if (!ev || ev.status === 'CANCELLED') return 'cancelled' as const;
    if (ev.startsAt <= now) return 'started' as const;
    // Sans changement de date ni de texte, la version n'a pas bougé : on la contrôle ici ; sinon updateEvent l'a déjà fait.
    if (Object.keys(eventPatch).length === 0 && ev.version !== expectedVersion) return 'conflict' as const;
    if (Object.keys(sidecar).length) await tx.wipeDeparture.update({ where: { eventId }, data: sidecar });
    await requestDiscordRefresh(tx, eventId); // le message Discord existant est modifié automatiquement
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'departure.updated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: eventId,
      details: { fields: [...Object.keys(eventPatch), ...Object.keys(sidecar)] },
      ip: actor.ip ?? null,
    });
    return 'ok' as const;
  });
  if (outcome === 'conflict') return { ok: false, code: 'conflict', current: (await getDeparture(prisma, eventId, now))! };
  if (outcome !== 'ok') return { ok: false, code: outcome };
  return { ok: true, departure: (await getDeparture(prisma, eventId, now))! };
}

export async function cancelDeparture(
  prisma: PrismaClient,
  actor: EventActor,
  eventId: string,
  expectedVersion: number,
  now: Date,
  ctx: DepartureCtx,
): Promise<DepartureResult> {
  if (!canPlanDeparture(ctx.perms)) return { ok: false, code: 'forbidden' };
  const cur = await prisma.wipeDeparture.findUnique({ where: { eventId } });
  if (cur?.status !== 'SCHEDULED') return { ok: false, code: cur?.status === 'CANCELLED' ? 'cancelled' : 'not_found' };
  const r = await cancelEvent(prisma, actor, eventId, expectedVersion, now, eventCtx(ctx));
  if (!r.ok) {
    if (r.code === 'conflict') return { ok: false, code: 'conflict', current: (await getDeparture(prisma, eventId, now))! };
    if (r.code !== 'cancelled') return { ok: false, code: r.code === 'started' ? 'started' : 'not_found' };
    // Opération déjà annulée ailleurs : on répare le statut du départ (opération idempotente).
  }
  await prisma.$transaction(async (tx) => {
    await tx.wipeDeparture.update({ where: { eventId }, data: { status: 'CANCELLED' } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'departure.cancelled',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: eventId,
      ip: actor.ip ?? null,
    });
  });
  return { ok: true, departure: (await getDeparture(prisma, eventId, now))! };
}
