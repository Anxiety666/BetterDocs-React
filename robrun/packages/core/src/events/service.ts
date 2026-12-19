import { randomBytes } from 'node:crypto';
import type { Db, Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { isSnowflake } from '../discord/snowflake';
import { cardsFor } from '../identity/service';
import type { CardLite } from '../identity/view';
import type { PermissionKey } from '../permissions';
import { cleanText } from '../text';
import {
  EVENT_CAPACITY_MAX,
  EVENT_DESCRIPTION_MAX,
  EVENT_DURATION_MAX,
  EVENT_DURATION_MIN,
  EVENT_OBJECTIVE_MAX,
  EVENT_TITLE_MAX,
  REMINDER_OFFSETS,
  type EventResponseValue,
} from './constants';

/**
 * Opérations du clan : règles métier PARTAGÉES site + bot. Principes :
 *  - visibilité par rôles Discord recalculée à chaque lecture (jamais de liste filtrée côté navigateur) ;
 *  - une réponse n'est possible que sur une opération ouverte, avant son début, et sous le nombre de places (verrou par opération,
 *    doublé par un déclencheur en base) ;
 *  - toute modification importante (date, heure, durée, places) ou l'annulation crée un avis pour les participants (envoyé par le bot) ;
 *  - jamais de contenu libre dans le journal d'audit (identifiants et noms de champs seulement).
 */

export interface EventActor {
  discordId: string;
  username: string;
  ip?: string | null;
}

export interface EventInput {
  title: string;
  description: string;
  objective: string;
  startsAt: Date;
  durationMinutes: number | null;
  capacity: number | null;
  roleIds: string[];
  /** Organisateur (identifiant Discord d'un membre du serveur) ; absent = l'auteur. */
  organizerId?: string | undefined;
  reminderOffsets: number[];
}

export interface EventIssue {
  field: string;
  message: string;
}

export type EventPhase = 'upcoming' | 'started' | 'past' | 'cancelled';

export interface EventCounts {
  present: number;
  absent: number;
  maybe: number;
}

export interface EventDto {
  id: string;
  title: string;
  description: string;
  objective: string;
  startsAt: string;
  endsAt: string | null;
  durationMinutes: number | null;
  capacity: number | null;
  /** Places restantes (`null` = illimité). */
  spotsLeft: number | null;
  status: 'OPEN' | 'CANCELLED';
  phase: EventPhase;
  organizerName: string;
  version: number;
  roleIds: string[];
  counts: EventCounts;
  myResponse: EventResponseValue | null;
  myAttendance: 'ATTENDED' | 'NO_SHOW' | null;
  /** Le lecteur peut modifier / annuler / marquer les présences. */
  canManage: boolean;
  /** Le lecteur peut répondre maintenant (ouverte, avant le début). */
  canRespond: boolean;
  reminderOffsets: number[];
  discord: { status: string; lastError: string | null; messageUrl: string | null } | null;
}

export interface ParticipantDto {
  name: string;
  response: EventResponseValue;
  attendance: 'ATTENDED' | 'NO_SHOW' | null;
  /** Identifiant Discord : renvoyé UNIQUEMENT aux gestionnaires (marquage des présences). */
  memberId?: string;
  /** Carte de joueur (cadre, emblème, titre), seulement si l'identité du membre est visible pour ce lecteur. Jamais d'identifiant. */
  card?: CardLite;
}

const newNonce = () => randomBytes(18).toString('base64url');

// ------------------------------------------------------------------ droits

type Perms = ReadonlySet<PermissionKey>;

/** Gère l'opération : droit `events.update`, ou son propre organisateur détenteur de `events.create`. Aucun droit n'est accordé par ce code. */
export function canManageEvent(perms: Perms, discordId: string, ev: { organizerId: string }): boolean {
  return perms.has('events.update') || (perms.has('events.create') && ev.organizerId === discordId);
}

export const DEFAULT_EVENT_DURATION_MINUTES = 120;

/** Fin de l'opération : début + durée (2 h par défaut quand aucune durée n'est donnée). */
export const endOf = (startsAt: Date, durationMinutes: number | null): Date =>
  new Date(startsAt.getTime() + (durationMinutes ?? DEFAULT_EVENT_DURATION_MINUTES) * 60_000);

export function eventPhase(ev: { status: string; startsAt: Date; endsAt: Date }, now: Date): EventPhase {
  if (ev.status === 'CANCELLED') return 'cancelled';
  if (ev.startsAt > now) return 'upcoming';
  return ev.endsAt > now ? 'started' : 'past';
}

export function visibleFilter(roleIds: readonly string[], seeAll: boolean): Prisma.ClanEventWhereInput {
  if (seeAll) return {};
  // Un brouillon d'opération (COMMAND CENTER) n'est visible que des gestionnaires.
  return {
    AND: [
      { OR: [{ roles: { none: {} } }, ...(roleIds.length ? [{ roles: { some: { roleId: { in: [...roleIds] } } } }] : [])] },
      { NOT: { plan: { is: { lifecycle: 'DRAFT' } } } },
    ],
  };
}

// ------------------------------------------------------------------ validation

export function validateEventInput(
  raw: Partial<Omit<EventInput, 'startsAt'>> & { startsAt?: Date | undefined },
  now: Date,
  opts: { partial: boolean },
): { ok: true; value: Partial<EventInput> } | { ok: false; issues: EventIssue[] } {
  const issues: EventIssue[] = [];
  const v: Partial<EventInput> = {};
  if (raw.title !== undefined) {
    const t = cleanText(raw.title);
    if (t.length < 1 || [...t].length > EVENT_TITLE_MAX)
      issues.push({ field: 'title', message: `Le titre doit comporter 1 à ${EVENT_TITLE_MAX} caractères.` });
    else v.title = t;
  } else if (!opts.partial) issues.push({ field: 'title', message: 'Le titre est obligatoire.' });
  if (raw.description !== undefined) {
    const t = cleanText(raw.description, { multiline: true });
    if ([...t].length > EVENT_DESCRIPTION_MAX)
      issues.push({ field: 'description', message: `La description est limitée à ${EVENT_DESCRIPTION_MAX} caractères.` });
    else v.description = t;
  }
  if (raw.objective !== undefined) {
    const t = cleanText(raw.objective);
    if ([...t].length > EVENT_OBJECTIVE_MAX)
      issues.push({ field: 'objective', message: `L'objectif est limité à ${EVENT_OBJECTIVE_MAX} caractères.` });
    else v.objective = t;
  }
  if (raw.startsAt !== undefined) {
    if (Number.isNaN(raw.startsAt.getTime())) issues.push({ field: 'startsAt', message: 'Date ou heure invalide.' });
    else if (raw.startsAt.getTime() <= now.getTime()) issues.push({ field: 'startsAt', message: 'Le début doit être dans le futur.' });
    else if (raw.startsAt.getTime() > now.getTime() + 2 * 365 * 86_400_000)
      issues.push({ field: 'startsAt', message: 'Date trop lointaine (2 ans maximum).' });
    else v.startsAt = raw.startsAt;
  } else if (!opts.partial) issues.push({ field: 'startsAt', message: 'La date et l’heure sont obligatoires.' });
  if (raw.durationMinutes !== undefined) {
    const d = raw.durationMinutes;
    if (d !== null && (!Number.isInteger(d) || d < EVENT_DURATION_MIN || d > EVENT_DURATION_MAX))
      issues.push({ field: 'durationMinutes', message: `La durée doit être comprise entre ${EVENT_DURATION_MIN} minutes et 24 heures.` });
    else v.durationMinutes = d;
  }
  if (raw.capacity !== undefined) {
    const c = raw.capacity;
    if (c !== null && (!Number.isInteger(c) || c < 1 || c > EVENT_CAPACITY_MAX))
      issues.push({
        field: 'capacity',
        message: `Le nombre de places doit être compris entre 1 et ${EVENT_CAPACITY_MAX} (vide = illimité).`,
      });
    else v.capacity = c;
  }
  if (raw.roleIds !== undefined) {
    const ids = [...new Set(raw.roleIds)];
    if (ids.length > 25) issues.push({ field: 'roleIds', message: 'Au plus 25 rôles.' });
    else if (!ids.every(isSnowflake)) issues.push({ field: 'roleIds', message: 'Identifiant de rôle invalide.' });
    else v.roleIds = ids;
  }
  if (raw.organizerId !== undefined) {
    if (!isSnowflake(raw.organizerId)) issues.push({ field: 'organizerId', message: 'Organisateur invalide.' });
    else v.organizerId = raw.organizerId;
  }
  if (raw.reminderOffsets !== undefined) {
    const o = [...new Set(raw.reminderOffsets)];
    if (!o.every((n) => (REMINDER_OFFSETS as readonly number[]).includes(n)))
      issues.push({ field: 'reminderOffsets', message: 'Délai de rappel non autorisé.' });
    else v.reminderOffsets = o.sort((a, b) => b - a);
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: v };
}

// ------------------------------------------------------------------ DTO

const INCLUDE = { roles: true, reminders: true, discord: true } satisfies Prisma.ClanEventInclude;
type Row = Prisma.ClanEventGetPayload<{ include: typeof INCLUDE }>;

async function countsFor(db: Db, ids: string[]): Promise<Map<string, EventCounts>> {
  const map = new Map<string, EventCounts>(ids.map((id) => [id, { present: 0, absent: 0, maybe: 0 }]));
  if (ids.length === 0) return map;
  const groups = await db.clanEventParticipation.groupBy({
    by: ['eventId', 'response'],
    where: { eventId: { in: ids } },
    _count: { _all: true },
  });
  for (const g of groups) {
    const c = map.get(g.eventId)!;
    if (g.response === 'PRESENT') c.present = g._count._all;
    else if (g.response === 'ABSENT') c.absent = g._count._all;
    else c.maybe = g._count._all;
  }
  return map;
}

function toDto(
  row: Row,
  now: Date,
  c: {
    counts: EventCounts;
    mine: { response: EventResponseValue; attendance: 'ATTENDED' | 'NO_SHOW' | null } | null;
    perms: Perms;
    viewerId: string;
    guildId: string | null;
  },
): EventDto {
  const phase = eventPhase(row, now);
  const full = row.capacity !== null && c.counts.present >= row.capacity;
  const roles = row.roles.map((r) => r.roleId);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    objective: row.objective,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.durationMinutes ? row.endsAt.toISOString() : null,
    durationMinutes: row.durationMinutes,
    capacity: row.capacity,
    spotsLeft: row.capacity === null ? null : Math.max(0, row.capacity - c.counts.present),
    status: row.status,
    phase,
    organizerName: row.organizerName,
    version: row.version,
    roleIds: canManageEvent(c.perms, c.viewerId, row) ? roles : [],
    counts: c.counts,
    myResponse: c.mine?.response ?? null,
    myAttendance: c.mine?.attendance ?? null,
    canManage: canManageEvent(c.perms, c.viewerId, row),
    canRespond: phase === 'upcoming' && c.perms.has('events.respond') && (!full || c.mine?.response === 'PRESENT'),
    reminderOffsets: row.reminders
      .filter((r) => r.status !== 'SKIPPED' || r.sentAt === null)
      .map((r) => r.offsetMinutes)
      .sort((a, b) => b - a),
    discord:
      row.discord && canManageEvent(c.perms, c.viewerId, row)
        ? {
            status: row.discord.status,
            lastError: row.discord.lastError,
            messageUrl:
              row.discord.messageId && row.discord.status !== 'DELETED' && c.guildId
                ? `https://discord.com/channels/${c.guildId}/${row.discord.channelId}/${row.discord.messageId}`
                : null,
          }
        : null,
  };
}

async function toDtos(db: Db, rows: Row[], now: Date, v: { perms: Perms; viewerId: string; guildId: string | null }): Promise<EventDto[]> {
  const ids = rows.map((r) => r.id);
  const [counts, mine] = await Promise.all([
    countsFor(db, ids),
    ids.length ? db.clanEventParticipation.findMany({ where: { eventId: { in: ids }, memberDiscordId: v.viewerId } }) : Promise.resolve([]),
  ]);
  const mineBy = new Map(mine.map((m) => [m.eventId, { response: m.response, attendance: m.attendance }]));
  return rows.map((r) => toDto(r, now, { counts: counts.get(r.id)!, mine: mineBy.get(r.id) ?? null, ...v }));
}

export interface Viewer {
  discordId: string;
  roleIds: readonly string[];
  permissions: Perms;
  guildId: string | null;
}

const seesAll = (v: Viewer) => v.permissions.has('events.update');

/** Opérations à venir ou en cours, visibles du lecteur. */
export async function listUpcomingEvents(prisma: PrismaClient, v: Viewer, now: Date, limit = 60): Promise<EventDto[]> {
  const rows = await prisma.clanEvent.findMany({
    where: {
      AND: [visibleFilter(v.roleIds, seesAll(v)), { status: 'OPEN' }, { endsAt: { gt: now } }],
    },
    include: INCLUDE,
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    take: Math.min(limit, 100),
  });
  return toDtos(prisma, rows, now, { perms: v.permissions, viewerId: v.discordId, guildId: v.guildId });
}

/** Historique : opérations terminées ou annulées, visibles du lecteur, plus récentes d'abord. */
export async function listPastEvents(
  prisma: PrismaClient,
  v: Viewer,
  now: Date,
  p: { page: number; pageSize: number },
): Promise<{ events: EventDto[]; total: number; page: number; pageCount: number }> {
  const where: Prisma.ClanEventWhereInput = {
    AND: [visibleFilter(v.roleIds, seesAll(v)), { OR: [{ status: 'CANCELLED' }, { endsAt: { lte: now } }] }],
  };
  const pageSize = Math.min(Math.max(1, p.pageSize), 50);
  const page = Math.max(1, p.page);
  const [total, rows] = await Promise.all([
    prisma.clanEvent.count({ where }),
    prisma.clanEvent.findMany({
      where,
      include: INCLUDE,
      orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  const dtos = await toDtos(prisma, rows, now, { perms: v.permissions, viewerId: v.discordId, guildId: v.guildId });
  return { events: dtos, total, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Une opération, SEULEMENT si elle est visible du lecteur (sinon `null` : l'existence n'est pas révélée). */
export async function getEvent(prisma: PrismaClient, v: Viewer, id: string, now: Date): Promise<EventDto | null> {
  const row = await prisma.clanEvent.findFirst({ where: { AND: [{ id }, visibleFilter(v.roleIds, seesAll(v))] }, include: INCLUDE });
  if (!row) return null;
  return (await toDtos(prisma, [row], now, { perms: v.permissions, viewerId: v.discordId, guildId: v.guildId }))[0] ?? null;
}

/** Liste des participants : visible de ceux qui voient l'opération. L'identifiant Discord n'est donné qu'aux gestionnaires. */
export async function listParticipants(
  prisma: PrismaClient,
  v: Viewer,
  id: string,
  cardOpts?: { viewerUserId: string; canFinance: boolean; withAvatars: boolean },
): Promise<ParticipantDto[] | null> {
  const ev = await prisma.clanEvent.findFirst({
    where: { AND: [{ id }, visibleFilter(v.roleIds, seesAll(v))] },
    select: { id: true, organizerId: true },
  });
  if (!ev) return null;
  const manage = canManageEvent(v.permissions, v.discordId, ev);
  const rows = await prisma.clanEventParticipation.findMany({
    where: { eventId: id },
    orderBy: [{ respondedAt: 'asc' }, { memberDiscordId: 'asc' }],
  });
  const users = await prisma.user.findMany({
    where: { discordId: { in: rows.map((r) => r.memberDiscordId) } },
    select: { id: true, discordId: true, username: true, globalName: true },
  });
  const nameBy = new Map(users.map((u) => [u.discordId, (u.globalName ?? '').trim() || u.username]));
  const cards = cardOpts
    ? await cardsFor(
        prisma,
        { userId: cardOpts.viewerUserId, canFinance: cardOpts.canFinance },
        users.map((u) => u.id),
        { withAvatars: cardOpts.withAvatars },
      )
    : {};
  const idBy = new Map(users.map((u) => [u.discordId, u.id]));
  const order = { PRESENT: 0, MAYBE: 1, ABSENT: 2 } as const;
  return rows
    .map((r) => ({
      name: nameBy.get(r.memberDiscordId) ?? 'Ancien membre',
      response: r.response,
      attendance: r.attendance,
      ...(cards[idBy.get(r.memberDiscordId) ?? ''] ? { card: cards[idBy.get(r.memberDiscordId)!] } : {}),
      ...(manage ? { memberId: r.memberDiscordId } : {}),
    }))
    .sort((a, b) => order[a.response] - order[b.response] || a.name.localeCompare(b.name, 'fr'));
}

// ------------------------------------------------------------------ file Discord / rappels / avis (dans la transaction)

/** Demande au bot de réécrire le message (comptes, date, annulation…). N'agit que sur une publication active. */
export async function requestDiscordRefresh(tx: Db, eventId: string): Promise<void> {
  await tx.clanEventDiscord.updateMany({
    where: { eventId, status: { in: ['PENDING', 'PUBLISHED'] }, deleteRequested: false },
    data: {
      desiredVersion: { increment: 1 },
      status: 'PENDING',
      attempts: 0,
      lastError: null,
      nextAttemptAt: new Date(0),
      lockedUntil: null,
    },
  });
}

/** (Re)planifie les rappels. Un rappel déjà envoyé n'est jamais rejoué ; un délai déjà dépassé est ignoré (jamais de rappel tardif). */
export async function scheduleReminders(tx: Db, eventId: string, startsAt: Date, offsets: readonly number[], now: Date): Promise<void> {
  const existing = await tx.clanEventReminder.findMany({ where: { eventId } });
  for (const offset of REMINDER_OFFSETS) {
    const row = existing.find((r) => r.offsetMinutes === offset);
    const wanted = offsets.includes(offset);
    const dueAt = new Date(startsAt.getTime() - offset * 60_000);
    if (row?.status === 'SENT' || row?.status === 'UNCERTAIN') continue;
    const status = wanted && dueAt > now ? 'PENDING' : 'SKIPPED';
    if (!row) {
      if (!wanted) continue;
      await tx.clanEventReminder.create({
        data: { eventId, offsetMinutes: offset, dueAt, status, nonce: newNonce(), nextAttemptAt: dueAt },
      });
    } else {
      await tx.clanEventReminder.update({
        where: { id: row.id },
        data: { dueAt, status, attempts: 0, lastError: null, lockedUntil: null, sendStartedAt: null, nextAttemptAt: dueAt },
      });
    }
  }
}

// ------------------------------------------------------------------ création / modification / annulation

export type EventResult =
  | { ok: true; event: EventDto; overCapacity?: number }
  | { ok: false; code: 'not_found' | 'forbidden' | 'cancelled' | 'started' | 'invalid' | 'organizer_unknown'; issues?: EventIssue[] }
  | { ok: false; code: 'conflict'; current: EventDto };

export interface EventCtx {
  perms: Perms;
  roleIds?: readonly string[];
  guildId: string | null;
  /** Salon Discord où publier (déjà vérifié par l'appelant : confidentialité, droits du bot), ou `null`. */
  discordChannelId?: string | null;
}

async function organizerOf(
  tx: Db,
  actor: EventActor,
  wanted: string | undefined,
  perms: Perms,
): Promise<{ id: string; name: string } | 'unknown' | 'forbidden'> {
  if (!wanted || wanted === actor.discordId) return { id: actor.discordId, name: actor.username.slice(0, 100) };
  if (!perms.has('events.update')) return 'forbidden';
  const u = await tx.user.findFirst({ where: { discordId: wanted, inGuild: true }, select: { username: true, globalName: true } });
  if (!u) return 'unknown';
  return { id: wanted, name: ((u.globalName ?? '').trim() || u.username).slice(0, 100) };
}

/** Corps de la création, dans une transaction déjà ouverte (le départ collectif crée l'opération et son départ d'un seul bloc). */
export async function createEventInTx(
  tx: Prisma.TransactionClient,
  actor: EventActor,
  input: EventInput,
  now: Date,
  ctx: EventCtx,
): Promise<string> {
  const org = await organizerOf(tx, actor, input.organizerId, ctx.perms);
  if (typeof org === 'string') return org;
  const ev = await tx.clanEvent.create({
    data: {
      title: input.title,
      description: input.description,
      objective: input.objective,
      startsAt: input.startsAt,
      endsAt: endOf(input.startsAt, input.durationMinutes),
      durationMinutes: input.durationMinutes,
      capacity: input.capacity,
      organizerId: org.id,
      organizerName: org.name,
      createdById: actor.discordId,
      createdBy: actor.username.slice(0, 100),
      roles: { create: input.roleIds.map((roleId) => ({ roleId })) },
    },
  });
  await scheduleReminders(tx, ev.id, ev.startsAt, input.reminderOffsets, now);
  if (ctx.discordChannelId)
    await tx.clanEventDiscord.create({
      data: { eventId: ev.id, channelId: ctx.discordChannelId, nonce: newNonce(), requestedBy: actor.discordId },
    });
  await writeAudit(tx, {
    category: 'SYSTEM',
    action: 'event.created',
    actorDiscordId: actor.discordId,
    actorName: actor.username,
    targetType: 'event',
    targetId: ev.id,
    details: { restricted: input.roleIds.length > 0, discord: Boolean(ctx.discordChannelId) },
    ip: actor.ip ?? null,
  });
  return ev.id;
}

export async function createEvent(
  prisma: PrismaClient,
  actor: EventActor,
  input: EventInput,
  now: Date,
  ctx: EventCtx,
): Promise<EventResult> {
  if (!ctx.perms.has('events.create')) return { ok: false, code: 'forbidden' };
  const id = await prisma.$transaction((tx) => createEventInTx(tx, actor, input, now, ctx));
  if (id === 'forbidden' || id === 'unknown') return { ok: false, code: id === 'unknown' ? 'organizer_unknown' : 'forbidden' };
  const event = await getEventById(prisma, id, now, ctx, actor.discordId);
  return { ok: true, event: event! };
}

async function getEventById(prisma: Db, id: string, now: Date, ctx: EventCtx, viewerId: string): Promise<EventDto | null> {
  const row = await prisma.clanEvent.findUnique({ where: { id }, include: INCLUDE });
  if (!row) return null;
  return (await toDtos(prisma, [row], now, { perms: ctx.perms, viewerId, guildId: ctx.guildId }))[0] ?? null;
}

const IMPORTANT_FIELDS = ['startsAt', 'durationMinutes', 'capacity'] as const;

/**
 * Modification. Concurrence optimiste (`expectedVersion`). Une opération commencée ou annulée n'est plus modifiable.
 * Date/heure, durée ou places modifiées : avis aux participants (si l'opération est publiée sur Discord) et rappels replanifiés.
 */
/** Corps de la mise à jour, exécutable dans une transaction déjà ouverte (utilisé aussi par le départ collectif : tout ou rien). */
export async function updateEventInTx(
  tx: Prisma.TransactionClient,
  actor: EventActor,
  id: string,
  expectedVersion: number,
  patch: Partial<EventInput>,
  now: Date,
  ctx: EventCtx,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'clanevent:' + id}, 0))`;
  const cur = await tx.clanEvent.findUnique({ where: { id }, include: INCLUDE });
  if (!cur) return { ok: false, code: 'not_found' } as const;
  if (!canManageEvent(ctx.perms, actor.discordId, cur)) return { ok: false, code: 'not_found' } as const; // jamais 403 : n'indique pas l'existence
  if (cur.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
  if (cur.startsAt <= now) return { ok: false, code: 'started' } as const;
  if (cur.version !== expectedVersion) return { ok: false, code: 'conflict' } as const;

  let organizer: { id: string; name: string } | null = null;
  if (patch.organizerId !== undefined && patch.organizerId !== cur.organizerId) {
    const o = await organizerOf(tx, actor, patch.organizerId, ctx.perms);
    if (typeof o === 'string') return { ok: false, code: o === 'unknown' ? 'organizer_unknown' : 'forbidden' } as const;
    organizer = o;
  }
  const data: Prisma.ClanEventUpdateInput = { version: { increment: 1 }, updatedBy: actor.username.slice(0, 100) };
  const changed: string[] = [];
  const set = <K extends 'title' | 'description' | 'objective' | 'startsAt' | 'durationMinutes' | 'capacity'>(k: K) => {
    const next = patch[k];
    if (next === undefined) return;
    const prev = cur[k];
    const same = next instanceof Date && prev instanceof Date ? next.getTime() === prev.getTime() : next === prev;
    if (same) return;
    (data as Record<string, unknown>)[k] = next;
    changed.push(k);
  };
  for (const k of ['title', 'description', 'objective', 'startsAt', 'durationMinutes', 'capacity'] as const) set(k);
  if (organizer) {
    data.organizerId = organizer.id;
    data.organizerName = organizer.name;
    changed.push('organizerId');
  }
  const roleIds = patch.roleIds;
  const rolesChanged =
    roleIds !== undefined &&
    [...roleIds].sort().join() !==
      cur.roles
        .map((r) => r.roleId)
        .sort()
        .join();
  if (rolesChanged) changed.push('roleIds');
  const offsetsChanged =
    patch.reminderOffsets !== undefined &&
    [...patch.reminderOffsets].sort().join() !==
      cur.reminders
        .filter((r) => r.status === 'PENDING')
        .map((r) => r.offsetMinutes)
        .sort()
        .join();
  if (offsetsChanged) changed.push('reminderOffsets');
  if (changed.length === 0) return { ok: true, noop: true } as const;

  if (changed.includes('startsAt') || changed.includes('durationMinutes'))
    data.endsAt = endOf(patch.startsAt ?? cur.startsAt, patch.durationMinutes === undefined ? cur.durationMinutes : patch.durationMinutes);
  const updated = await tx.clanEvent.update({ where: { id }, data });
  if (rolesChanged) {
    await tx.clanEventRole.deleteMany({ where: { eventId: id } });
    if (roleIds.length) await tx.clanEventRole.createMany({ data: roleIds.map((roleId) => ({ eventId: id, roleId })) });
  }
  const timeChanged = changed.includes('startsAt');
  if (timeChanged || offsetsChanged) {
    const offsets = patch.reminderOffsets ?? cur.reminders.filter((r) => r.status !== 'SKIPPED').map((r) => r.offsetMinutes);
    await scheduleReminders(tx, id, updated.startsAt, offsets, now);
  }
  const important = changed.filter((f) => (IMPORTANT_FIELDS as readonly string[]).includes(f));
  if (important.length && cur.discord && cur.discord.status !== 'DELETED' && !cur.discord.deleteRequested) {
    await tx.clanEventNotice.create({
      data: {
        eventId: id,
        kind: 'CHANGED',
        nonce: newNonce(),
        summary: {
          changed: important,
          startsAt: updated.startsAt.toISOString(),
          previousStartsAt: cur.startsAt.toISOString(),
          durationMinutes: updated.durationMinutes,
          capacity: updated.capacity,
          previousCapacity: cur.capacity,
        },
      },
    });
  }
  await requestDiscordRefresh(tx, id);
  const present = updated.capacity === null ? 0 : await tx.clanEventParticipation.count({ where: { eventId: id, response: 'PRESENT' } });
  await writeAudit(tx, {
    category: 'SYSTEM',
    action: 'event.updated',
    actorDiscordId: actor.discordId,
    actorName: actor.username,
    targetType: 'event',
    targetId: id,
    details: { fields: changed, notified: important.length > 0 },
    ip: actor.ip ?? null,
  });
  return {
    ok: true,
    noop: false,
    over: updated.capacity !== null && present > updated.capacity ? present - updated.capacity : 0,
  } as const;
}

export async function updateEvent(
  prisma: PrismaClient,
  actor: EventActor,
  id: string,
  expectedVersion: number,
  patch: Partial<EventInput>,
  now: Date,
  ctx: EventCtx,
): Promise<EventResult> {
  const out = await prisma.$transaction((tx) => updateEventInTx(tx, actor, id, expectedVersion, patch, now, ctx));
  if (!out.ok) {
    if (out.code === 'conflict') {
      const current = await getEventById(prisma, id, now, ctx, actor.discordId);
      return current ? { ok: false, code: 'conflict', current } : { ok: false, code: 'not_found' };
    }
    return out;
  }
  const event = await getEventById(prisma, id, now, ctx, actor.discordId);
  return { ok: true, event: event!, ...('over' in out && out.over ? { overCapacity: out.over } : {}) };
}

/** Annulation (jamais de suppression : l'historique est conservé). Les participants sont avertis, les rappels abandonnés. */
export async function cancelEvent(
  prisma: PrismaClient,
  actor: EventActor,
  id: string,
  expectedVersion: number,
  now: Date,
  ctx: EventCtx,
): Promise<EventResult> {
  const out = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'clanevent:' + id}, 0))`;
    const cur = await tx.clanEvent.findUnique({ where: { id }, include: { discord: true } });
    if (!cur) return { ok: false, code: 'not_found' } as const;
    if (!canManageEvent(ctx.perms, actor.discordId, cur)) return { ok: false, code: 'not_found' } as const; // jamais 403 : n'indique pas l'existence
    if (cur.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    if (cur.startsAt <= now) return { ok: false, code: 'started' } as const;
    if (cur.version !== expectedVersion) return { ok: false, code: 'conflict' } as const;
    await tx.clanEvent.update({
      where: { id },
      data: { status: 'CANCELLED', cancelledAt: now, version: { increment: 1 }, updatedBy: actor.username.slice(0, 100) },
    });
    await tx.clanEventReminder.updateMany({ where: { eventId: id, status: 'PENDING' }, data: { status: 'SKIPPED', lockedUntil: null } });
    if (cur.discord && cur.discord.status !== 'DELETED' && !cur.discord.deleteRequested)
      await tx.clanEventNotice.create({
        data: { eventId: id, kind: 'CANCELLED', nonce: newNonce(), summary: { previousStartsAt: cur.startsAt.toISOString() } },
      });
    await requestDiscordRefresh(tx, id);
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'event.cancelled',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: id,
      ip: actor.ip ?? null,
    });
    return { ok: true } as const;
  });
  if (!out.ok) {
    if (out.code === 'conflict') {
      const current = await getEventById(prisma, id, now, ctx, actor.discordId);
      return current ? { ok: false, code: 'conflict', current } : { ok: false, code: 'not_found' };
    }
    return out;
  }
  return { ok: true, event: (await getEventById(prisma, id, now, ctx, actor.discordId))! };
}

// ------------------------------------------------------------------ réponses des membres

export type RespondResult =
  | { ok: true; response: EventResponseValue; event: EventDto }
  | { ok: false; code: 'not_found' | 'cancelled' | 'started' | 'full' | 'forbidden' | 'not_open' };

/**
 * Réponse d'un membre (site ET boutons Discord : même règle). Visibilité vérifiée sur les rôles ACTUELS ; opération introuvable
 * ou réservée à d'autres rôles = « not_found » (rien n'est révélé). Modifiable jusqu'au début.
 */
export async function respondToEvent(
  prisma: PrismaClient,
  actor: { discordId: string; username: string; roleIds: readonly string[]; permissions: Perms; ip?: string | null },
  eventId: string,
  response: EventResponseValue,
  now: Date,
  guildId: string | null,
): Promise<RespondResult> {
  if (!actor.permissions.has('events.view') || !actor.permissions.has('events.respond')) return { ok: false, code: 'forbidden' };
  const res = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'clanevent:' + eventId}, 0))`;
    const ev = await tx.clanEvent.findFirst({
      where: { AND: [{ id: eventId }, visibleFilter(actor.roleIds, actor.permissions.has('events.update'))] },
      include: { plan: { select: { lifecycle: true } } },
    });
    if (!ev) return { ok: false, code: 'not_found' } as const;
    if (ev.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    if (ev.startsAt <= now) return { ok: false, code: 'started' } as const;
    // Une opération préparée avec le COMMAND CENTER n'accepte de réponses qu'inscriptions ouvertes (ou équipe prête).
    if (ev.plan && (ev.plan.lifecycle === 'DRAFT' || ev.plan.lifecycle === 'PLANNED')) return { ok: false, code: 'not_open' } as const;
    const mine = await tx.clanEventParticipation.findUnique({
      where: { eventId_memberDiscordId: { eventId, memberDiscordId: actor.discordId } },
    });
    if (mine?.response === response) return { ok: true, changed: false } as const;
    if (response === 'PRESENT' && ev.capacity !== null) {
      const present = await tx.clanEventParticipation.count({
        where: { eventId, response: 'PRESENT', memberDiscordId: { not: actor.discordId } },
      });
      if (present >= ev.capacity) return { ok: false, code: 'full' } as const;
    }
    await tx.clanEventParticipation.upsert({
      where: { eventId_memberDiscordId: { eventId, memberDiscordId: actor.discordId } },
      create: { eventId, memberDiscordId: actor.discordId, response, respondedAt: now },
      update: { response, respondedAt: now, attendance: null },
    });
    if (response === 'ABSENT') {
      // Une composition d'équipe ne garde jamais un membre qui vient de se déclarer absent.
      const u = await tx.user.findUnique({ where: { discordId: actor.discordId }, select: { id: true } });
      if (u) await tx.operationRosterEntry.deleteMany({ where: { eventId, userId: u.id } });
    }
    await requestDiscordRefresh(tx, eventId);
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'event.response',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: eventId,
      details: { response, changed: mine !== null },
      ip: actor.ip ?? null,
    });
    return { ok: true, changed: true } as const;
  });
  if (!res.ok) return res;
  const row = await prisma.clanEvent.findUniqueOrThrow({ where: { id: eventId }, include: INCLUDE });
  const [event] = await toDtos(prisma, [row], now, { perms: actor.permissions, viewerId: actor.discordId, guildId });
  return { ok: true, response, event: event! };
}

// ------------------------------------------------------------------ présences réelles (suivi)

export type AttendanceResult = { ok: true; updated: number } | { ok: false; code: 'not_found' | 'forbidden' | 'not_started' | 'cancelled' };

export async function markAttendance(
  prisma: PrismaClient,
  actor: EventActor,
  id: string,
  entries: { memberId: string; attendance: 'ATTENDED' | 'NO_SHOW' | null }[],
  now: Date,
  perms: Perms,
): Promise<AttendanceResult> {
  return prisma.$transaction(async (tx) => {
    const ev = await tx.clanEvent.findUnique({ where: { id } });
    if (!ev) return { ok: false, code: 'not_found' } as const;
    if (!canManageEvent(perms, actor.discordId, ev)) return { ok: false, code: 'not_found' } as const; // jamais 403 : n'indique pas l'existence
    if (ev.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    if (ev.startsAt > now) return { ok: false, code: 'not_started' } as const;
    let updated = 0;
    for (const e of entries) {
      const r = await tx.clanEventParticipation.updateMany({
        where: { eventId: id, memberDiscordId: e.memberId },
        data: { attendance: e.attendance },
      });
      updated += r.count;
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'event.attendance',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: id,
      details: { count: updated },
      ip: actor.ip ?? null,
    });
    return { ok: true, updated } as const;
  });
}

// ------------------------------------------------------------------ suivi des participations

export interface ParticipationStat {
  name: string;
  /** Opérations passées auxquelles la personne avait répondu « présent ». */
  answeredPresent: number;
  attended: number;
  noShow: number;
}

/** Suivi par membre sur les opérations terminées visibles du lecteur (gestionnaires : toutes). Identifiants non exposés. */
export async function participationStats(prisma: PrismaClient, v: Viewer, now: Date, sinceDays = 90): Promise<ParticipationStat[]> {
  const since = new Date(now.getTime() - sinceDays * 86_400_000);
  const rows = await prisma.clanEventParticipation.findMany({
    where: { event: { AND: [visibleFilter(v.roleIds, seesAll(v)), { status: 'OPEN', startsAt: { gte: since }, endsAt: { lte: now } }] } },
    select: { memberDiscordId: true, response: true, attendance: true },
    take: 5000,
  });
  const by = new Map<string, ParticipationStat & { id: string }>();
  const users = await prisma.user.findMany({
    where: { discordId: { in: [...new Set(rows.map((r) => r.memberDiscordId))] } },
    select: { discordId: true, username: true, globalName: true },
  });
  const nameBy = new Map(users.map((u) => [u.discordId, (u.globalName ?? '').trim() || u.username]));
  for (const r of rows) {
    const s = by.get(r.memberDiscordId) ?? {
      id: r.memberDiscordId,
      name: nameBy.get(r.memberDiscordId) ?? 'Ancien membre',
      answeredPresent: 0,
      attended: 0,
      noShow: 0,
    };
    if (r.response === 'PRESENT') s.answeredPresent++;
    if (r.attendance === 'ATTENDED') s.attended++;
    if (r.attendance === 'NO_SHOW') s.noShow++;
    by.set(r.memberDiscordId, s);
  }
  return [...by.values()]
    .map(({ id: _id, ...s }) => s)
    .sort((a, b) => b.attended - a.attended || b.answeredPresent - a.answeredPresent || a.name.localeCompare(b.name, 'fr'))
    .slice(0, 100);
}

/** Mon propre suivi (sur toutes mes opérations passées). */
export async function myParticipation(
  prisma: PrismaClient,
  discordId: string,
  now: Date,
): Promise<{ answeredPresent: number; attended: number; noShow: number }> {
  const rows = await prisma.clanEventParticipation.findMany({
    where: { memberDiscordId: discordId, event: { status: 'OPEN', endsAt: { lte: now } } },
    select: { response: true, attendance: true },
  });
  return {
    answeredPresent: rows.filter((r) => r.response === 'PRESENT').length,
    attended: rows.filter((r) => r.attendance === 'ATTENDED').length,
    noShow: rows.filter((r) => r.attendance === 'NO_SHOW').length,
  };
}

// ------------------------------------------------------------------ réglages

export interface EventSettingsView {
  channelId: string | null;
  reminderOffsets: number[];
}

export async function getEventSettings(db: Db): Promise<EventSettingsView> {
  const row = await db.clanEventSettings.findUnique({ where: { id: 'events' } });
  return {
    channelId: row?.channelId && isSnowflake(row.channelId) ? row.channelId : null,
    reminderOffsets: (row?.reminderOffsets ?? []).filter((n) => (REMINDER_OFFSETS as readonly number[]).includes(n)),
  };
}

export async function setEventSettings(
  prisma: PrismaClient,
  actor: EventActor,
  next: { channelId?: string | null; reminderOffsets?: number[] },
  now: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const data: Prisma.ClanEventSettingsUpdateInput = { updatedBy: actor.username.slice(0, 100), updatedAt: now };
    if (next.channelId !== undefined) data.channelId = next.channelId;
    if (next.reminderOffsets !== undefined) data.reminderOffsets = { set: [...new Set(next.reminderOffsets)].sort((a, b) => b - a) };
    await tx.clanEventSettings.update({ where: { id: 'events' }, data });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'event.settings_updated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event_settings',
      targetId: 'events',
      details: { channel: next.channelId !== undefined, reminders: next.reminderOffsets !== undefined },
      ip: actor.ip ?? null,
    });
  });
}
