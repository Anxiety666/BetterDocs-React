import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import type { PermissionKey } from '../permissions';
import { cleanText } from '../text';
import { isSquadBannerKey } from './squad-banners';
import { bestSlots, type BestSlot, type DeclaredSlot } from './templates';

type Perms = ReadonlySet<PermissionKey>;
export interface Who {
  userId: string;
  discordId: string;
  username: string;
  permissions: Perms;
}
export type Fail = 'not_found' | 'forbidden' | 'invalid' | 'conflict' | 'too_many';
export type Res<T = object> = ({ ok: true } & T) | { ok: false; code: Fail; message?: string };
const txt = (s: string | undefined, max: number) => cleanText(s ?? '').slice(0, max);

// ============================================================================================================ disponibilités
export interface AvailabilityInput {
  kind: 'WEEKLY' | 'ONEOFF' | 'UNAVAILABLE';
  weekday?: number;
  startMinute?: number;
  endMinute?: number;
  startsAt?: Date;
  endsAt?: Date;
  note?: string;
}
const MAX_AVAIL = 40;

function validAvailability(a: AvailabilityInput): string | null {
  if (a.kind === 'WEEKLY') {
    if (!Number.isInteger(a.weekday) || a.weekday! < 1 || a.weekday! > 7) return 'Jour invalide.';
    if (
      !Number.isInteger(a.startMinute) ||
      !Number.isInteger(a.endMinute) ||
      a.startMinute! < 0 ||
      a.endMinute! > 1440 ||
      a.endMinute! - a.startMinute! < 30
    )
      return 'Plage horaire invalide (30 minutes minimum).';
    if (a.startMinute! % 30 || a.endMinute! % 30) return 'Les plages se règlent par pas de 30 minutes.';
    return null;
  }
  if (!a.startsAt || !a.endsAt || a.endsAt <= a.startsAt) return 'Dates invalides.';
  if (a.endsAt.getTime() - a.startsAt.getTime() > 400 * 86_400_000) return 'Période trop longue.';
  return null;
}

/** Ajoute un créneau pour SOI-MÊME (jamais pour un autre membre). Déclaratif uniquement. */
export async function addAvailability(prisma: PrismaClient, me: Who, input: AvailabilityInput): Promise<Res<{ id: string }>> {
  if (!me.permissions.has('events.respond')) return { ok: false, code: 'forbidden' };
  const err = validAvailability(input);
  if (err) return { ok: false, code: 'invalid', message: err };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'avail:' + me.userId}, 0))`;
    if ((await tx.memberAvailability.count({ where: { userId: me.userId } })) >= MAX_AVAIL) return { ok: false, code: 'too_many' } as const;
    const row = await tx.memberAvailability.create({
      data: {
        userId: me.userId,
        kind: input.kind,
        weekday: input.kind === 'WEEKLY' ? input.weekday : null,
        startMinute: input.kind === 'WEEKLY' ? input.startMinute : null,
        endMinute: input.kind === 'WEEKLY' ? input.endMinute : null,
        startsAt: input.kind === 'WEEKLY' ? null : input.startsAt,
        endsAt: input.kind === 'WEEKLY' ? null : input.endsAt,
        note: txt(input.note, 200),
      },
    });
    return { ok: true, id: row.id } as const;
  });
}

export async function removeAvailability(prisma: PrismaClient, me: Who, id: string): Promise<Res> {
  const n = await prisma.memberAvailability.deleteMany({ where: { id, userId: me.userId } });
  return n.count ? { ok: true } : { ok: false, code: 'not_found' };
}

export interface MyAvailability {
  slots: {
    id: string;
    kind: string;
    weekday: number | null;
    startMinute: number | null;
    endMinute: number | null;
    startsAt: Date | null;
    endsAt: Date | null;
    note: string;
  }[];
  preference: { activityKinds: string[]; specialties: string[]; listed: boolean };
  gear: { assetId: string; quantity: number }[];
}
export async function myAvailability(prisma: PrismaClient, me: Who): Promise<MyAvailability> {
  const [slots, pref, gear] = await Promise.all([
    prisma.memberAvailability.findMany({
      where: { userId: me.userId },
      orderBy: [{ kind: 'asc' }, { weekday: 'asc' }, { startMinute: 'asc' }, { startsAt: 'asc' }],
    }),
    prisma.memberPreference.findUnique({ where: { userId: me.userId } }),
    prisma.memberGear.findMany({ where: { userId: me.userId }, select: { assetId: true, quantity: true }, orderBy: { assetId: 'asc' } }),
  ]);
  return {
    slots,
    preference: { activityKinds: pref?.activityKinds ?? [], specialties: pref?.specialties ?? [], listed: pref?.listed ?? false },
    gear,
  };
}

export async function savePreference(
  prisma: PrismaClient,
  me: Who,
  p: { activityKinds?: string[]; specialties?: string[]; listed?: boolean },
): Promise<Res> {
  if (!me.permissions.has('events.respond')) return { ok: false, code: 'forbidden' };
  const clean = (l: string[] | undefined) => (l ? [...new Set(l.map((s) => txt(s, 40)).filter(Boolean))].slice(0, 12) : undefined);
  await prisma.memberPreference.upsert({
    where: { userId: me.userId },
    create: {
      userId: me.userId,
      activityKinds: clean(p.activityKinds) ?? [],
      specialties: clean(p.specialties) ?? [],
      listed: p.listed ?? false,
    },
    update: { activityKinds: clean(p.activityKinds), specialties: clean(p.specialties), listed: p.listed },
  });
  return { ok: true };
}

/** Équipement DÉCLARÉ par le membre (jamais lu depuis le jeu). `assetId` doit exister dans le catalogue central. */
export async function setGear(
  prisma: PrismaClient,
  me: Who,
  items: { assetId: string; quantity: number }[],
): Promise<Res<{ count: number }>> {
  if (!me.permissions.has('events.respond')) return { ok: false, code: 'forbidden' };
  if (
    items.length > 80 ||
    items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 9999) ||
    new Set(items.map((i) => i.assetId)).size !== items.length
  )
    return { ok: false, code: 'invalid' };
  return prisma.$transaction(async (tx) => {
    const known = await tx.gameAsset.count({ where: { id: { in: items.map((i) => i.assetId) } } });
    if (known !== items.length) return { ok: false, code: 'invalid', message: 'Objet inconnu du catalogue.' } as const;
    await tx.memberGear.deleteMany({ where: { userId: me.userId } });
    for (const i of items) await tx.memberGear.create({ data: { userId: me.userId, assetId: i.assetId, quantity: i.quantity } });
    return { ok: true, count: items.length } as const;
  });
}

export interface TeamAvailability {
  /** Nombre de membres ayant déclaré au moins un créneau hebdomadaire (agrégat, jamais une liste nominative). */
  declaredCount: number;
  best: (BestSlot & { names: string[] })[];
}
/**
 * Vue d'équipe pour les responsables (`events.update`). Les NOMS ne sont donnés que pour les membres ayant accepté d'être listés
 * (`MemberPreference.listed`) ; sinon uniquement le nombre. Absences temporaires prises en compte à `now` seulement pour le décompte.
 */
export async function teamAvailability(prisma: PrismaClient, viewer: Who): Promise<Res<{ data: TeamAvailability }>> {
  if (!viewer.permissions.has('events.update')) return { ok: false, code: 'forbidden' };
  const rows = await prisma.memberAvailability.findMany({
    where: { kind: 'WEEKLY', user: { inGuild: true } },
    select: {
      userId: true,
      weekday: true,
      startMinute: true,
      endMinute: true,
      user: { select: { username: true, globalName: true, commandPreference: { select: { listed: true } } } },
    },
  });
  const slots: DeclaredSlot[] = rows.map((r) => ({
    userId: r.userId,
    weekday: r.weekday!,
    startMinute: r.startMinute!,
    endMinute: r.endMinute!,
  }));
  const listed = new Map(rows.filter((r) => r.user.commandPreference?.listed).map((r) => [r.userId, r.user.globalName ?? r.user.username]));
  const best = bestSlots(slots).map((b) => ({
    ...b,
    userIds: [],
    names: b.userIds.flatMap((id) => (listed.has(id) ? [listed.get(id)!] : [])),
  }));
  return { ok: true, data: { declaredCount: new Set(rows.map((r) => r.userId)).size, best } };
}

// ============================================================================================================ escouades
export interface SquadInput {
  name: string;
  kind: 'PERMANENT' | 'TEMPORARY';
  objective?: string;
  specialties?: string[];
  leaderUserId?: string | null;
  expiresAt?: Date | null;
  memberUserIds?: { userId: string; function?: string }[];
  /** Bannière cosmétique : `undefined` = inchangée, `null` = par défaut, sinon identifiant du catalogue (refusé s'il est inconnu). */
  bannerKey?: string | null;
}
const canManageSquads = (p: Perms) => p.has('events.update');

/** Escouade = organisation du clan : AUCUN effet sur les permissions du site ni sur les rôles Discord. */
export async function saveSquad(prisma: PrismaClient, actor: Who, id: string | null, input: SquadInput): Promise<Res<{ id: string }>> {
  if (!canManageSquads(actor.permissions)) return { ok: false, code: 'forbidden' };
  const name = txt(input.name, 40);
  if (name.length < 2) return { ok: false, code: 'invalid', message: 'Le nom doit comporter au moins 2 caractères.' };
  const members = input.memberUserIds ?? [];
  if (new Set(members.map((m) => m.userId)).size !== members.length) return { ok: false, code: 'invalid' };
  if (input.bannerKey !== undefined && input.bannerKey !== null && !isSquadBannerKey(input.bannerKey))
    return { ok: false, code: 'invalid', message: 'Bannière inconnue.' };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'squads'}, 0))`;
    const settings = await tx.commandSettings.findUnique({ where: { id: 'command' } });
    if (members.length > (settings?.squadMaxMembers ?? 12)) return { ok: false, code: 'too_many' } as const;
    const ids = [...members.map((m) => m.userId), ...(input.leaderUserId ? [input.leaderUserId] : [])];
    const known = await tx.user.count({ where: { id: { in: [...new Set(ids)] }, inGuild: true } });
    if (known !== new Set(ids).size) return { ok: false, code: 'invalid', message: 'Membre inconnu ou absent du serveur.' } as const;
    if (input.leaderUserId && !members.some((m) => m.userId === input.leaderUserId))
      return { ok: false, code: 'invalid', message: 'Le chef doit faire partie de l’escouade.' } as const;
    const data = {
      name,
      kind: input.kind,
      objective: txt(input.objective, 300),
      specialties: [...new Set((input.specialties ?? []).map((s) => txt(s, 30)).filter(Boolean))].slice(0, 8),
      leaderUserId: input.leaderUserId ?? null,
      expiresAt: input.kind === 'TEMPORARY' ? (input.expiresAt ?? null) : null,
      ...(input.bannerKey !== undefined ? { bannerKey: input.bannerKey } : {}),
    };
    let squadId = id;
    if (id) {
      if (!(await tx.squad.findUnique({ where: { id }, select: { id: true } }))) return { ok: false, code: 'not_found' } as const;
      await tx.squad.update({ where: { id }, data });
    } else squadId = (await tx.squad.create({ data: { ...data, createdBy: actor.discordId } })).id;
    if (input.memberUserIds) {
      await tx.squadMember.deleteMany({ where: { squadId: squadId! } });
      for (const m of members)
        await tx.squadMember.create({ data: { squadId: squadId!, userId: m.userId, function: txt(m.function, 40) } });
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: id ? 'squad.updated' : 'squad.created',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'squad',
      targetId: squadId!,
      details: { members: members.length },
    });
    return { ok: true, id: squadId! } as const;
  });
}

export async function archiveSquad(prisma: PrismaClient, actor: Who, id: string): Promise<Res> {
  if (!canManageSquads(actor.permissions)) return { ok: false, code: 'forbidden' };
  const done = await prisma.$transaction(async (tx) => {
    const n = await tx.squad.updateMany({ where: { id, active: true }, data: { active: false } });
    if (!n.count) return false;
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'squad.archived',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'squad',
      targetId: id,
    });
    return true;
  });
  if (!done) return { ok: false, code: 'not_found' };
  return { ok: true };
}

export interface SquadDto {
  id: string;
  name: string;
  kind: string;
  objective: string;
  specialties: string[];
  active: boolean;
  expiresAt: Date | null;
  leaderUserId: string | null;
  /** Bannière cosmétique valide, ou null (défaut). */
  bannerKey: string | null;
  members: { userId: string; name: string; function: string }[];
  /** Opérations passées/à venir (nombre) — historique autorisé = opérations non annulées. */
  operations: { upcoming: number; done: number };
}
export async function listSquads(prisma: PrismaClient, viewer: Who, now: Date, includeArchived = false): Promise<SquadDto[]> {
  if (!viewer.permissions.has('events.view')) return [];
  const rows = await prisma.squad.findMany({
    where: includeArchived && canManageSquads(viewer.permissions) ? {} : { active: true },
    orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    include: {
      members: { include: { user: { select: { username: true, globalName: true, inGuild: true } } } },
      operations: {
        include: { plan: { select: { event: { select: { status: true, startsAt: true, roles: { select: { roleId: true } } } } } } },
      },
    },
  });
  return rows.map((s) => {
    // Le décompte n'inclut jamais une opération ciblée par rôles : il ne révèle pas son existence.
    const ops = s.operations.map((o) => o.plan.event).filter((e) => e.status === 'OPEN' && e.roles.length === 0);
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      objective: s.objective,
      specialties: s.specialties,
      active: s.active,
      expiresAt: s.expiresAt,
      leaderUserId: s.leaderUserId,
      bannerKey: isSquadBannerKey(s.bannerKey) ? s.bannerKey : null,
      members: s.members
        .filter((m) => m.user.inGuild)
        .map((m) => ({ userId: m.userId, name: m.user.globalName ?? m.user.username, function: m.function })),
      operations: { upcoming: ops.filter((e) => e.startsAt > now).length, done: ops.filter((e) => e.startsAt <= now).length },
    };
  });
}

// ============================================================================================================ missions
import { MISSION_PRIORITIES, MISSION_PRIORITY_LABEL, MISSION_STATUSES, MISSION_STATUS_LABEL, type MissionStatus } from './people-constants';
export { MISSION_PRIORITIES, MISSION_PRIORITY_LABEL, MISSION_STATUSES, MISSION_STATUS_LABEL, type MissionStatus };
const isStatus = (s: string): s is MissionStatus => (MISSION_STATUSES as readonly string[]).includes(s);

export interface MissionInput {
  title: string;
  description?: string;
  priority?: string;
  dueAt?: Date | null;
  eventId?: string | null;
  squadId?: string | null;
  assigneeUserId?: string | null;
  checklist?: { label: string; done: boolean }[];
}
export interface MissionDto {
  id: string;
  title: string;
  description: string;
  status: MissionStatus;
  priority: string;
  dueAt: Date | null;
  eventId: string | null;
  squadId: string | null;
  assigneeUserId: string | null;
  assigneeName: string | null;
  blockedReason: string;
  checklist: { label: string; done: boolean }[];
  version: number;
  mine: boolean;
  overdue: boolean;
}

const cleanChecklist = (c: { label: string; done: boolean }[] | undefined) =>
  (c ?? [])
    .slice(0, 30)
    .map((x) => ({ label: txt(x.label, 120), done: Boolean(x.done) }))
    .filter((x) => x.label);
const toDto = (
  m: {
    id: string;
    title: string;
    description: string;
    status: string;
    priority: string;
    dueAt: Date | null;
    eventId: string | null;
    squadId: string | null;
    assigneeUserId: string | null;
    blockedReason: string;
    checklist: unknown;
    version: number;
  },
  name: string | null,
  me: string,
  now: Date,
): MissionDto => ({
  id: m.id,
  title: m.title,
  description: m.description,
  status: isStatus(m.status) ? m.status : 'TODO',
  priority: m.priority,
  dueAt: m.dueAt,
  eventId: m.eventId,
  squadId: m.squadId,
  assigneeUserId: m.assigneeUserId,
  assigneeName: name,
  blockedReason: m.blockedReason,
  checklist: Array.isArray(m.checklist) ? (m.checklist as { label: string; done: boolean }[]) : [],
  version: m.version,
  mine: m.assigneeUserId === me,
  overdue: m.status !== 'DONE' && m.dueAt !== null && m.dueAt < now,
});

/** Création : `events.update`. Aucune expérience n'est jamais attribuée pour une mission (aucun lien avec la progression). */
export async function createMission(prisma: PrismaClient, actor: Who, input: MissionInput, now: Date): Promise<Res<{ id: string }>> {
  if (!actor.permissions.has('events.update')) return { ok: false, code: 'forbidden' };
  const title = txt(input.title, 120);
  if (title.length < 3) return { ok: false, code: 'invalid', message: 'Le titre doit comporter au moins 3 caractères.' };
  if (input.priority && !(MISSION_PRIORITIES as readonly string[]).includes(input.priority)) return { ok: false, code: 'invalid' };
  return prisma.$transaction(async (tx) => {
    if ((await tx.mission.count({ where: { status: { not: 'DONE' } } })) >= 300) return { ok: false, code: 'too_many' } as const;
    if (input.assigneeUserId && !(await tx.user.count({ where: { id: input.assigneeUserId, inGuild: true } })))
      return { ok: false, code: 'invalid', message: 'Membre inconnu.' } as const;
    if (input.eventId && !(await tx.clanEvent.count({ where: { id: input.eventId } })))
      return { ok: false, code: 'invalid', message: 'Opération inconnue.' } as const;
    if (input.squadId && !(await tx.squad.count({ where: { id: input.squadId } })))
      return { ok: false, code: 'invalid', message: 'Escouade inconnue.' } as const;
    const m = await tx.mission.create({
      data: {
        title,
        description: txt(input.description, 2000),
        priority: input.priority ?? 'NORMAL',
        dueAt: input.dueAt ?? null,
        eventId: input.eventId ?? null,
        squadId: input.squadId ?? null,
        assigneeUserId: input.assigneeUserId ?? null,
        status: input.assigneeUserId ? 'ASSIGNED' : 'TODO',
        checklist: cleanChecklist(input.checklist),
        createdBy: actor.discordId,
      },
    });
    await tx.missionHistory.create({
      data: { missionId: m.id, actorId: actor.userId, actorName: actor.username.slice(0, 100), action: 'created', details: {}, at: now },
    });
    return { ok: true, id: m.id } as const;
  });
}

export interface MissionPatch extends Partial<MissionInput> {
  status?: string;
  blockedReason?: string;
}
/**
 * Mise à jour avec concurrence optimiste. Responsables (`events.update`) : tout. Assigné (`events.respond`) : statut, raison de blocage
 * et cases de SA mission uniquement. Chaque changement écrit l'historique (ajout seul).
 */
export async function updateMission(
  prisma: PrismaClient,
  actor: Who,
  id: string,
  expectedVersion: number,
  patch: MissionPatch,
  now: Date,
): Promise<Res<{ version: number }>> {
  const manager = actor.permissions.has('events.update');
  if (patch.status !== undefined && !isStatus(patch.status)) return { ok: false, code: 'invalid' };
  if (patch.priority && !(MISSION_PRIORITIES as readonly string[]).includes(patch.priority)) return { ok: false, code: 'invalid' };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'mission:' + id}, 0))`;
    const cur = await tx.mission.findUnique({ where: { id } });
    if (!cur) return { ok: false, code: 'not_found' } as const;
    const own = cur.assigneeUserId === actor.userId && actor.permissions.has('events.respond') && actor.permissions.has('events.view');
    if (!manager && !own) return { ok: false, code: 'not_found' } as const;
    if (cur.version !== expectedVersion) return { ok: false, code: 'conflict' } as const;
    const touchesManagerFields =
      patch.title !== undefined ||
      patch.description !== undefined ||
      patch.priority !== undefined ||
      patch.dueAt !== undefined ||
      patch.assigneeUserId !== undefined ||
      patch.squadId !== undefined ||
      patch.eventId !== undefined;
    if (!manager && touchesManagerFields) return { ok: false, code: 'forbidden' } as const;
    if (patch.assigneeUserId && !(await tx.user.count({ where: { id: patch.assigneeUserId, inGuild: true } })))
      return { ok: false, code: 'invalid', message: 'Membre inconnu.' } as const;
    if (patch.eventId && !(await tx.clanEvent.count({ where: { id: patch.eventId } })))
      return { ok: false, code: 'invalid', message: 'Opération inconnue.' } as const;
    if (patch.squadId && !(await tx.squad.count({ where: { id: patch.squadId } })))
      return { ok: false, code: 'invalid', message: 'Escouade inconnue.' } as const;
    let status = patch.status ?? cur.status;
    if (patch.assigneeUserId !== undefined && patch.status === undefined)
      status = patch.assigneeUserId ? (cur.status === 'TODO' ? 'ASSIGNED' : cur.status) : cur.status === 'ASSIGNED' ? 'TODO' : cur.status;
    if (status === 'BLOCKED' && !(patch.blockedReason ?? cur.blockedReason).trim())
      return { ok: false, code: 'invalid', message: 'Indiquez ce qui bloque la mission.' } as const;
    const data = {
      title: patch.title === undefined ? undefined : txt(patch.title, 120),
      description: patch.description === undefined ? undefined : txt(patch.description, 2000),
      priority: patch.priority,
      dueAt: patch.dueAt,
      eventId: patch.eventId,
      squadId: patch.squadId,
      assigneeUserId: patch.assigneeUserId,
      status,
      blockedReason: status === 'BLOCKED' ? txt(patch.blockedReason ?? cur.blockedReason, 200) : '',
      checklist: patch.checklist === undefined ? undefined : cleanChecklist(patch.checklist),
      completedAt: status === 'DONE' ? (cur.completedAt ?? now) : null,
      version: { increment: 1 },
    };
    const upd = await tx.mission.update({ where: { id }, data });
    const changed = Object.entries(patch)
      .filter(([, v]) => v !== undefined)
      .map(([k]) => k);
    await tx.missionHistory.create({
      data: {
        missionId: id,
        actorId: actor.userId,
        actorName: actor.username.slice(0, 100),
        action: cur.status !== status ? `status:${cur.status}->${status}` : 'updated',
        details: { fields: changed },
        at: now,
      },
    });
    return { ok: true, version: upd.version } as const;
  });
}

export async function addMissionComment(prisma: PrismaClient, actor: Who, id: string, body: string, now: Date): Promise<Res> {
  const text = txt(body, 1000);
  if (!text) return { ok: false, code: 'invalid' };
  const m = await prisma.mission.findUnique({ where: { id }, select: { assigneeUserId: true } });
  const allowed = actor.permissions.has('events.update') || (m?.assigneeUserId === actor.userId && actor.permissions.has('events.respond'));
  if (!m || !allowed) return { ok: false, code: 'not_found' };
  await prisma.missionComment.create({
    data: { missionId: id, authorId: actor.userId, authorName: actor.username.slice(0, 100), body: text, createdAt: now },
  });
  return { ok: true };
}

/** Tableau : responsables = toutes les missions ; autres = les leurs. Le tri est stable (priorité puis échéance). */
export async function listMissions(prisma: PrismaClient, viewer: Who, now: Date, scope: 'all' | 'mine' = 'all'): Promise<MissionDto[]> {
  if (!viewer.permissions.has('events.view')) return [];
  const all = viewer.permissions.has('events.update') && scope === 'all';
  const rows = await prisma.mission.findMany({
    where: all ? {} : { assigneeUserId: viewer.userId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    take: 400,
  });
  const ids = [...new Set(rows.flatMap((r) => (r.assigneeUserId ? [r.assigneeUserId] : [])))];
  const users = ids.length
    ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, globalName: true } })
    : [];
  const names = new Map(users.map((u) => [u.id, u.globalName ?? u.username]));
  const rank = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 } as Record<string, number>;
  return rows
    .map((r) => toDto(r, r.assigneeUserId ? (names.get(r.assigneeUserId) ?? null) : null, viewer.userId, now))
    .sort(
      (a, b) => (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2) || (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity),
    );
}

export async function missionDetail(prisma: PrismaClient, viewer: Who, id: string) {
  const m = await prisma.mission.findUnique({
    where: { id },
    include: { comments: { orderBy: { createdAt: 'asc' }, take: 100 }, history: { orderBy: { at: 'desc' }, take: 50 } },
  });
  if (!m) return null;
  if (!viewer.permissions.has('events.update') && m.assigneeUserId !== viewer.userId) return null;
  return {
    comments: m.comments.map((c) => ({ id: c.id, author: c.authorName, body: c.body, at: c.createdAt })),
    history: m.history.map((h) => ({ id: h.id, actor: h.actorName, action: h.action, at: h.at })),
  };
}
