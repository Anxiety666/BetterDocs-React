import 'server-only';
import {
  RECURRENCES,
  addAvailability,
  addMissionComment,
  archiveSquad,
  calendarItems,
  commandOverview,
  createOperation,
  getEventSettings,
  type EventInput,
  myPreparation,
  teamReadiness,
  createMission,
  createSeries,
  exportIcs,
  getPlanView,
  lessonsForKind,
  listMissions,
  listSquads,
  missionDetail,
  myAvailability,
  parseParisLocal,
  rangeFor,
  removeAvailability,
  saveDebrief,
  savePlan,
  savePreference,
  saveSquad,
  setGear,
  setLifecycle,
  setRoster,
  slotConflicts,
  teamAvailability,
  tickChecklist,
  updateMission,
  wipePrep,
  LIFECYCLES,
  type PlanViewer,
  type Who,
  getOperationSettings,
  saveOperationSettings,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { CARD_PERMISSIONS, cardsOf } from './cards';
import { checkDiscordTarget, eventFields, parseEventFields } from './events';
import { parseQuery, readJson } from './http';

const ID = /^[a-z0-9]{20,32}$/;
const SEES = ['events.update'] as const;

const pv = (ctx: AuthContext): PlanViewer => ({
  discordId: ctx.user.discordId,
  userId: ctx.user.id,
  roleIds: ctx.roleIds,
  permissions: ctx.permissions,
});
const who = (ctx: AuthContext): Who => ({
  userId: ctx.user.id,
  discordId: ctx.user.discordId,
  username: ctx.user.username,
  permissions: ctx.permissions,
});
const actorOf = (ctx: AuthContext, ip: string) => ({ discordId: ctx.user.discordId, username: ctx.user.username, ip });

interface Fail {
  ok: false;
  code: string;
  message?: string;
}
/** Correspondance des codes du cœur → réponses HTTP. Une opération/mission invisible = 404, jamais 403. */
function failure(r: Fail): Response {
  switch (r.code) {
    case 'not_found':
      return apiError(404, 'introuvable', 'Élément introuvable ou non accessible.');
    case 'forbidden':
      return apiError(403, 'permission_insuffisante', r.message ?? 'Vous n’avez pas le droit de faire cela.');
    case 'conflict':
      return apiError(409, 'conflit_version', 'Cet élément a été modifié entre-temps. Rechargez-le avant de réessayer.');
    case 'cancelled':
      return apiError(409, 'operation_annulee', 'Cette opération est annulée.');
    case 'bad_state':
      return apiError(409, 'etat_invalide', r.message ?? 'Ce changement n’est pas possible dans l’état actuel.');
    case 'not_started':
      return apiError(409, 'operation_non_commencee', 'Cette opération n’a pas encore commencé.');
    case 'too_many':
      return apiError(422, 'limite_atteinte', r.message ?? 'Limite atteinte.');
    default:
      return apiError(422, 'donnees_invalides', r.message ?? 'Données invalides.');
  }
}

const dateQ = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

/** GET /api/command/overview — données du COMMAND CENTER (décisions et agrégats réservés aux gestionnaires). */
export async function handleCommandOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'command-overview', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const now = deps.now();
  return jsonResponse({ serverNow: now.toISOString(), overview: await commandOverview(deps.prisma, pv(g.ctx), now) });
}

/** GET /api/command/calendar?view=&date= */
export async function handleCommandCalendar(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'command-calendar', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(
    req,
    z.object({ view: z.enum(['day', 'week', 'month', 'agenda']).default('week'), date: dateQ.optional() }).strict(),
  );
  if (!q.ok) return q.response;
  const now = deps.now();
  let anchor = now;
  if (q.data.date) {
    const p = parseParisLocal(`${q.data.date}T12:00`);
    if (!p.ok) return apiError(400, 'requete_invalide', 'Date invalide.');
    anchor = p.date;
  }
  const range = rangeFor(q.data.view, anchor);
  const items = await calendarItems(deps.prisma, pv(g.ctx), range.from, range.to);
  return jsonResponse({
    serverNow: now.toISOString(),
    range: { view: range.view, from: range.from.toISOString(), to: range.to.toISOString(), days: range.days },
    items,
  });
}

/** GET /api/command/ics — export .ics des opérations visibles (aucun service externe, aucun jeton dans l'URL). */
export async function handleCommandIcs(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'command-ics', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const now = deps.now();
  const ics = await exportIcs(deps.prisma, pv(g.ctx), new Date(now.getTime() - 86_400_000), new Date(now.getTime() + 90 * 86_400_000), now);
  return new Response(ics, {
    status: 200,
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'attachment; filename="operations-du-clan.ics"',
      'cache-control': 'no-store',
    },
  });
}

/** GET /api/command/conflicts?startsAtLocal=&durationMinutes=&excludeId= — chevauchements d'une plage proposée. */
export async function handleCommandConflicts(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'command-conflicts', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(
    req,
    z
      .object({
        startsAtLocal: localDate,
        durationMinutes: z.coerce.number().int().min(5).max(1440).default(120),
        excludeId: z.string().regex(ID).optional(),
      })
      .strict(),
  );
  if (!q.ok) return q.response;
  const p = parseParisLocal(q.data.startsAtLocal);
  if (!p.ok) return apiError(422, 'donnees_invalides', p.message);
  const end = new Date(p.date.getTime() + q.data.durationMinutes * 60_000);
  return jsonResponse({ conflicts: await slotConflicts(deps.prisma, pv(g.ctx), p.date, end, q.data.excludeId) });
}

// ------------------------------------------------------------------------------------------------ disponibilités
const availSchema = z
  .object({
    kind: z.enum(['WEEKLY', 'ONEOFF', 'UNAVAILABLE']),
    weekday: z.number().int().min(1).max(7).optional(),
    startMinute: z.number().int().min(0).max(1440).optional(),
    endMinute: z.number().int().min(0).max(1440).optional(),
    startsAtLocal: localDate.optional(),
    endsAtLocal: localDate.optional(),
    note: z.string().max(200).optional(),
  })
  .strict();

export async function handleAvailabilityGet(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['events.view'], userLimit: { name: 'avail-get', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({ mine: await myAvailability(deps.prisma, who(g.ctx)) });
}

export async function handleAvailabilityAdd(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.respond'],
    mutate: true,
    userLimit: { name: 'avail-add', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, availSchema, 2048);
  if (!body.ok) return body.response;
  const d = body.data;
  let startsAt: Date | undefined;
  let endsAt: Date | undefined;
  if (d.kind !== 'WEEKLY') {
    const a = d.startsAtLocal ? parseParisLocal(d.startsAtLocal) : null;
    const b = d.endsAtLocal ? parseParisLocal(d.endsAtLocal) : null;
    if (!a?.ok || !b?.ok) return apiError(422, 'donnees_invalides', 'Dates invalides.');
    startsAt = a.date;
    endsAt = b.date;
  }
  const r = await addAvailability(deps.prisma, who(g.ctx), {
    kind: d.kind,
    weekday: d.weekday,
    startMinute: d.startMinute,
    endMinute: d.endMinute,
    startsAt,
    endsAt,
    note: d.note,
  });
  return r.ok ? jsonResponse({ id: r.id }, 201) : failure(r);
}

export async function handleAvailabilityRemove(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.respond'],
    mutate: true,
    userLimit: { name: 'avail-remove', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, z.object({ id: z.string().regex(ID) }).strict());
  if (!q.ok) return q.response;
  const r = await removeAvailability(deps.prisma, who(g.ctx), q.data.id);
  return r.ok ? jsonResponse({ ok: true }) : failure(r);
}

const prefSchema = z
  .object({
    preference: z
      .object({
        activityKinds: z.array(z.string().max(40)).max(12).optional(),
        specialties: z.array(z.string().max(40)).max(12).optional(),
        listed: z.boolean().optional(),
      })
      .strict()
      .optional(),
    gear: z
      .array(z.object({ assetId: z.string().min(1).max(40), quantity: z.number().int().min(1).max(9999) }).strict())
      .max(80)
      .optional(),
  })
  .strict();

export async function handleAvailabilitySave(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.respond'],
    mutate: true,
    userLimit: { name: 'avail-save', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, prefSchema, 16 * 1024);
  if (!body.ok) return body.response;
  if (body.data.preference) {
    const r = await savePreference(deps.prisma, who(g.ctx), body.data.preference);
    if (!r.ok) return failure(r);
  }
  if (body.data.gear) {
    const r = await setGear(deps.prisma, who(g.ctx), body.data.gear);
    if (!r.ok) return failure(r);
  }
  return jsonResponse({ mine: await myAvailability(deps.prisma, who(g.ctx)) });
}

export async function handleAvailabilityTeam(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.update'],
    userLimit: { name: 'avail-team', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const r = await teamAvailability(deps.prisma, who(g.ctx));
  return r.ok ? jsonResponse({ team: r.data }) : failure(r);
}

// ------------------------------------------------------------------------------------------------ escouades
const squadSchema = z
  .object({
    name: z.string().max(60),
    kind: z.enum(['PERMANENT', 'TEMPORARY']),
    objective: z.string().max(400).optional(),
    specialties: z.array(z.string().max(40)).max(8).optional(),
    leaderUserId: z.string().regex(ID).nullable().optional(),
    /** Bannière cosmétique : absente = inchangée, null = par défaut ; la valeur est revalidée par le cœur (catalogue fermé). */
    bannerKey: z
      .string()
      .max(40)
      .regex(/^[a-z0-9][a-z0-9-]*$/)
      .nullable()
      .optional(),
    expiresAtLocal: localDate.nullable().optional(),
    members: z
      .array(z.object({ userId: z.string().regex(ID), function: z.string().max(60).optional() }).strict())
      .max(30)
      .optional(),
  })
  .strict();

export async function handleSquadList(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: [...SEES, ...CARD_PERMISSIONS],
    userLimit: { name: 'squad-list', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, z.object({ archived: z.enum(['1']).optional() }).strict());
  if (!q.ok) return q.response;
  const squads = await listSquads(deps.prisma, who(g.ctx), deps.now(), q.data.archived === '1');
  const cards = await cardsOf(
    deps,
    g.ctx,
    squads.flatMap((s) => s.members.map((m) => m.userId)),
  );
  return jsonResponse({ squads, cards });
}

export async function handleSquadSave(deps: Deps, req: Request, id: string | null): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.update'],
    mutate: true,
    userLimit: { name: 'squad-save', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (id !== null && !ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, squadSchema, 16 * 1024);
  if (!body.ok) return body.response;
  const d = body.data;
  let expiresAt: Date | null = null;
  if (d.expiresAtLocal) {
    const p = parseParisLocal(d.expiresAtLocal);
    if (!p.ok) return apiError(422, 'donnees_invalides', p.message);
    expiresAt = p.date;
  }
  const r = await saveSquad(deps.prisma, who(g.ctx), id, {
    name: d.name,
    kind: d.kind,
    objective: d.objective,
    specialties: d.specialties,
    leaderUserId: d.leaderUserId ?? null,
    expiresAt,
    memberUserIds: d.members,
    bannerKey: d.bannerKey,
  });
  return r.ok ? jsonResponse({ id: r.id }, id ? 200 : 201) : failure(r);
}

export async function handleSquadArchive(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.update'],
    mutate: true,
    userLimit: { name: 'squad-archive', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const r = await archiveSquad(deps.prisma, who(g.ctx), id);
  return r.ok ? jsonResponse({ ok: true }) : failure(r);
}

// ------------------------------------------------------------------------------------------------ missions
const missionBase = {
  title: z.string().max(160),
  description: z.string().max(2000),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
  dueAtLocal: localDate.nullable(),
  eventId: z.string().regex(ID).nullable(),
  squadId: z.string().regex(ID).nullable(),
  assigneeUserId: z.string().regex(ID).nullable(),
  checklist: z.array(z.object({ label: z.string().max(120), done: z.boolean() }).strict()).max(30),
};
const missionCreate = z
  .object({
    title: missionBase.title,
    description: missionBase.description.optional(),
    priority: missionBase.priority.optional(),
    dueAtLocal: missionBase.dueAtLocal.optional(),
    eventId: missionBase.eventId.optional(),
    squadId: missionBase.squadId.optional(),
    assigneeUserId: missionBase.assigneeUserId.optional(),
    checklist: missionBase.checklist.optional(),
  })
  .strict();
const missionPatch = z
  .object({
    expectedVersion: z.number().int().min(1),
    title: missionBase.title.optional(),
    description: missionBase.description.optional(),
    priority: missionBase.priority.optional(),
    dueAtLocal: missionBase.dueAtLocal.optional(),
    eventId: missionBase.eventId.optional(),
    squadId: missionBase.squadId.optional(),
    assigneeUserId: missionBase.assigneeUserId.optional(),
    checklist: missionBase.checklist.optional(),
    status: z.enum(['TODO', 'ASSIGNED', 'IN_PROGRESS', 'BLOCKED', 'DONE']).optional(),
    blockedReason: z.string().max(200).optional(),
  })
  .strict();

function dueOf(local: string | null | undefined): { ok: true; value: Date | null | undefined } | { ok: false; response: Response } {
  if (local === undefined) return { ok: true, value: undefined };
  if (local === null) return { ok: true, value: null };
  const p = parseParisLocal(local);
  return p.ok ? { ok: true, value: p.date } : { ok: false, response: apiError(422, 'donnees_invalides', p.message) };
}

export async function handleMissionList(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'mission-list', limit: 90, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, z.object({ scope: z.enum(['all', 'mine']).default('all') }).strict());
  if (!q.ok) return q.response;
  return jsonResponse({
    serverNow: deps.now().toISOString(),
    missions: await listMissions(deps.prisma, who(g.ctx), deps.now(), q.data.scope),
    canManage: g.ctx.permissions.has('events.update'),
  });
}

export async function handleMissionCreate(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.update'],
    mutate: true,
    userLimit: { name: 'mission-create', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, missionCreate, 8 * 1024);
  if (!body.ok) return body.response;
  const due = dueOf(body.data.dueAtLocal);
  if (!due.ok) return due.response;
  const { dueAtLocal: _d, ...rest } = body.data;
  void _d;
  const r = await createMission(deps.prisma, who(g.ctx), { ...rest, dueAt: due.value }, deps.now());
  return r.ok ? jsonResponse({ id: r.id }, 201) : failure(r);
}

export async function handleMissionUpdate(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    mutate: true,
    userLimit: { name: 'mission-update', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, missionPatch, 8 * 1024);
  if (!body.ok) return body.response;
  const due = dueOf(body.data.dueAtLocal);
  if (!due.ok) return due.response;
  const { expectedVersion, dueAtLocal: _d, ...rest } = body.data;
  void _d;
  const r = await updateMission(deps.prisma, who(g.ctx), id, expectedVersion, { ...rest, dueAt: due.value }, deps.now());
  return r.ok ? jsonResponse({ version: r.version }) : failure(r);
}

export async function handleMissionDetail(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'mission-detail', limit: 90, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const d = await missionDetail(deps.prisma, who(g.ctx), id);
  return d ? jsonResponse(d) : apiError(404, 'introuvable', 'Mission introuvable.');
}

export async function handleMissionComment(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    mutate: true,
    userLimit: { name: 'mission-comment', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, z.object({ body: z.string().min(1).max(1000) }).strict(), 2048);
  if (!body.ok) return body.response;
  const r = await addMissionComment(deps.prisma, who(g.ctx), id, body.data.body, deps.now());
  return r.ok ? jsonResponse({ ok: true }, 201) : failure(r);
}

// ------------------------------------------------------------------------------------------------ plan d'opération
const planSchema = z
  .object({
    expectedVersion: z.number().int().min(1).nullable(),
    kind: z.string().max(20).optional(),
    templateKey: z.string().max(20).nullable().optional(),
    difficulty: z.string().max(10).optional(),
    prerequisites: z.string().max(1000).optional(),
    briefing: z.string().max(4000).optional(),
    minParticipants: z.number().int().min(1).max(500).nullable().optional(),
    budgetEstimate: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .optional(),
    leaderDiscordId: z
      .string()
      .regex(/^\d{17,20}$/)
      .nullable()
      .optional(),
    objectives: z
      .array(z.object({ id: z.string().regex(ID).optional(), label: z.string().max(200), isMain: z.boolean() }).strict())
      .max(40)
      .optional(),
    checklist: z
      .array(z.object({ id: z.string().regex(ID).optional(), scope: z.enum(['TEAM', 'PERSONAL']), label: z.string().max(200) }).strict())
      .max(40)
      .optional(),
    loadout: z
      .array(
        z
          .object({
            id: z.string().regex(ID).optional(),
            assetId: z.string().min(1).max(40),
            label: z.string().max(120),
            quantity: z.number().int().min(1).max(999),
            perMember: z.boolean(),
            alternative: z.string().max(120).nullable().optional(),
            squadId: z.string().regex(ID).nullable().optional(),
          })
          .strict(),
      )
      .max(40)
      .optional(),
    squadIds: z.array(z.string().regex(ID)).max(12).optional(),
  })
  .strict();

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('lifecycle'), to: z.enum(LIFECYCLES) }).strict(),
  z
    .object({
      action: z.literal('roster'),
      expectedVersion: z.number().int().optional(),
      entries: z
        .array(
          z
            .object({
              userId: z.string().regex(ID),
              slot: z.enum(['PRIMARY', 'SUBSTITUTE']),
              squadId: z.string().regex(ID).nullable().optional(),
            })
            .strict(),
        )
        .max(100),
    })
    .strict(),
  z.object({ action: z.literal('tick'), itemId: z.string().regex(ID), done: z.boolean() }).strict(),
  z
    .object({
      action: z.literal('debrief'),
      difficulties: z.string().max(3000).optional(),
      lessons: z.string().max(3000).optional(),
      suggestions: z.string().max(3000).optional(),
      financialNote: z.string().max(1000).optional(),
      objectives: z
        .array(z.object({ id: z.string().regex(ID), status: z.enum(['DONE', 'MISSED', 'OPEN']) }).strict())
        .max(40)
        .optional(),
    })
    .strict(),
  z.object({ action: z.literal('series'), rule: z.enum(RECURRENCES), count: z.number().int().min(1).max(52) }).strict(),
]);

export async function handleOperationPlanGet(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: [...SEES, ...CARD_PERMISSIONS],
    userLimit: { name: 'plan-get', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const view = await getPlanView(deps.prisma, pv(g.ctx), id);
  if (!view) return apiError(404, 'introuvable', 'Opération introuvable ou sans plan.');
  const lessons = await lessonsForKind(deps.prisma, pv(g.ctx), view.kind, deps.now());
  const cards = await cardsOf(
    deps,
    g.ctx,
    view.roster.map((r) => r.userId),
  );
  return jsonResponse({ serverNow: deps.now().toISOString(), plan: view, lessons: lessons.filter((l) => l.eventId !== id), cards });
}

export async function handleOperationPlanSave(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: ['events.update', 'events.create'],
    mutate: true,
    userLimit: { name: 'plan-save', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, planSchema, 32 * 1024);
  if (!body.ok) return body.response;
  const { expectedVersion, ...input } = body.data;
  const r = await savePlan(deps.prisma, actorOf(g.ctx, g.ip), g.ctx.permissions, id, input, expectedVersion);
  return r.ok ? jsonResponse({ version: r.version }) : failure(r);
}

export async function handleOperationAction(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: ['events.update', 'events.create', 'events.respond', 'contributions.view'],
    mutate: true,
    userLimit: { name: 'plan-action', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, actionSchema, 32 * 1024);
  if (!body.ok) return body.response;
  const a = body.data;
  const actor = actorOf(g.ctx, g.ip);
  const now = deps.now();
  switch (a.action) {
    case 'lifecycle': {
      const r = await setLifecycle(deps.prisma, actor, g.ctx.permissions, id, a.to, now);
      return r.ok ? jsonResponse({ lifecycle: r.lifecycle }) : failure(r);
    }
    case 'roster': {
      const r = await setRoster(deps.prisma, actor, g.ctx.permissions, id, a.entries, a.expectedVersion);
      return r.ok ? jsonResponse({ count: r.count, version: r.version }) : failure(r);
    }
    case 'tick': {
      const r = await tickChecklist(deps.prisma, pv(g.ctx), id, a.itemId, a.done, now);
      return r.ok ? jsonResponse({ ok: true }) : failure(r);
    }
    case 'debrief': {
      const { action: _a, ...input } = a;
      void _a;
      const r = await saveDebrief(deps.prisma, actor, g.ctx.permissions, id, input, now);
      return r.ok ? jsonResponse({ ok: true }) : failure(r);
    }
    case 'series': {
      const r = await createSeries(deps.prisma, actor, g.ctx.permissions, id, a.rule, a.count, now, deps.config.guildId);
      return r.ok ? jsonResponse({ created: r.created, skipped: r.skipped }, 201) : failure(r);
    }
  }
}

/** GET /api/command/wipe — centre de préparation du Wipe (lecture seule : ne déclenche aucun Wipe). */
export async function handleWipePrep(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'wipe-prep', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const now = deps.now();
  return jsonResponse({ serverNow: now.toISOString(), ...(await wipePrep(deps.prisma, pv(g.ctx), now)) });
}

/** GET /api/command/assets?q= — recherche dans le catalogue central (identifiant + nom + catégorie ; jamais de chemin d'image). */
export async function handleCommandAssets(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['events.view'], userLimit: { name: 'command-assets', limit: 90, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = parseQuery(
    req,
    z
      .object({
        q: z.string().trim().min(2).max(40).optional(),
        slug: z
          .string()
          .regex(/^[a-z0-9][a-z0-9._-]{0,120}$/)
          .optional(),
      })
      .strict()
      .refine((v) => (v.q === undefined) !== (v.slug === undefined), 'q ou slug'),
  );
  if (!q.ok) return q.response;
  const rows = await deps.prisma.gameAsset.findMany({
    where: q.data.slug
      ? { slug: q.data.slug }
      : { OR: [{ nameEn: { contains: q.data.q, mode: 'insensitive' } }, { nameFr: { contains: q.data.q, mode: 'insensitive' } }] },
    orderBy: [{ nameEn: 'asc' }],
    take: 20,
    select: { id: true, nameEn: true, nameFr: true, category: true, variantRank: true },
  });
  return jsonResponse({
    assets: rows.map((r) => ({ id: r.id, label: r.nameFr ?? r.nameEn, category: r.category, variantRank: r.variantRank })),
  });
}

/** GET /api/command/members?q= — sélecteur de membres (même exposition que l'annuaire : `events.update` ET `members.view`). */
export async function handleCommandMembers(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.update', 'members.view'],
    userLimit: { name: 'command-members', limit: 90, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, z.object({ q: z.string().trim().max(40).optional() }).strict());
  if (!q.ok) return q.response;
  const users = await deps.prisma.user.findMany({
    where: {
      inGuild: true,
      NOT: { discordId: { startsWith: 'anon_' } },
      ...(q.data.q
        ? { OR: [{ username: { contains: q.data.q, mode: 'insensitive' } }, { globalName: { contains: q.data.q, mode: 'insensitive' } }] }
        : {}),
    },
    orderBy: [{ globalName: 'asc' }, { username: 'asc' }],
    take: 100,
    select: { id: true, username: true, globalName: true },
  });
  return jsonResponse({ members: users.map((u) => ({ id: u.id, name: u.globalName ?? u.username })) });
}

// ------------------------------------------------------------------------------------------------ préparation
/** GET /api/command/preparation — « Ma préparation » : uniquement les données du lecteur (équipement DÉCLARÉ, jamais l'inventaire du jeu). */
export async function handleMyPreparation(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'command-prep', limit: 90, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const now = deps.now();
  const prep = await myPreparation(deps.prisma, pv(g.ctx), now);
  return jsonResponse({ serverNow: now.toISOString(), preparation: prep });
}

/** GET /api/command/operations/{id}/readiness — synthèse collective réservée aux gestionnaires (sinon 404 : l'opération n'existe pas pour les autres). */
export async function handleTeamReadiness(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES,
    userLimit: { name: 'command-readiness', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const r = await teamReadiness(deps.prisma, pv(g.ctx), id);
  if (!r) return apiError(404, 'introuvable', 'Opération introuvable.');
  return jsonResponse({ readiness: r });
}

// ------------------------------------------------------------------------------------------------ création guidée
const createOperationSchema = z
  .object({
    event: z
      .object({
        title: eventFields.title,
        startsAtLocal: eventFields.startsAtLocal,
        description: eventFields.description.optional(),
        objective: eventFields.objective.optional(),
        durationMinutes: eventFields.durationMinutes.optional(),
        capacity: eventFields.capacity.optional(),
        roleIds: eventFields.roleIds.optional(),
        organizerId: eventFields.organizerId.optional(),
        reminderOffsets: eventFields.reminderOffsets.optional(),
      })
      .strict(),
    plan: planSchema.omit({ expectedVersion: true }),
    state: z.enum(['DRAFT', 'PLANNED', 'REGISTRATION']),
    publishToDiscord: z.boolean().optional(),
    /** Clé d'idempotence du formulaire (16–64 caractères) : un double clic ne crée qu'une opération. */
    idempotencyKey: z
      .string()
      .regex(/^[A-Za-z0-9_-]{16,64}$/)
      .optional(),
  })
  .strict();

/**
 * POST /api/command/operations — parcours guidé : opération + plan en un seul bloc. Un brouillon n'est jamais publié et reste invisible
 * des membres ; la publication Discord reprend les contrôles de la création classique (salon, confidentialité, droits du bot).
 */
export async function handleOperationCreate(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.create'],
    mutate: true,
    userLimit: { name: 'operation-create', limit: 15, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, createOperationSchema, 64 * 1024);
  if (!body.ok) return body.response;
  const now = deps.now();
  const settings = await getEventSettings(deps.prisma);
  const commandSettings = await getOperationSettings(deps.prisma);
  const parsed = parseEventFields(
    {
      description: '',
      objective: '',
      durationMinutes: null,
      capacity: null,
      roleIds: [],
      // Rappels : seulement ceux que les responsables ont choisis dans les réglages du COMMAND CENTER (aucun par défaut).
      reminderOffsets: commandSettings.defaultReminderOffsets,
      ...body.data.event,
    },
    now,
    false,
  );
  if (!parsed.ok) return parsed.response;
  const v = parsed.value;
  const input: EventInput = {
    title: v.title!,
    description: v.description ?? '',
    objective: v.objective ?? '',
    startsAt: v.startsAt!,
    durationMinutes: v.durationMinutes ?? null,
    capacity: v.capacity ?? null,
    roleIds: v.roleIds ?? [],
    organizerId: v.organizerId,
    reminderOffsets: v.reminderOffsets ?? [],
  };
  let channelId: string | null = null;
  if (body.data.publishToDiscord) {
    if (body.data.state === 'DRAFT')
      return apiError(422, 'donnees_invalides', 'Un brouillon ne se publie pas sur Discord : passez d’abord à « inscriptions ouvertes ».');
    if (!settings.channelId)
      return apiError(409, 'salon_non_configure', 'Aucun salon Discord n’est configuré pour les opérations (réglage « Salon Discord »).');
    const refused = await checkDiscordTarget(deps, settings.channelId, input.roleIds);
    if (refused) return refused;
    channelId = settings.channelId;
  }
  const r = await createOperation(
    deps.prisma,
    actorOf(g.ctx, g.ip),
    input,
    body.data.plan,
    body.data.state,
    now,
    {
      perms: g.ctx.permissions,
      guildId: deps.config.guildId,
      discordChannelId: channelId,
    },
    body.data.idempotencyKey ?? null,
  );
  if (r.ok) return jsonResponse({ eventId: r.eventId, lifecycle: r.lifecycle, replayed: r.replayed === true }, r.replayed ? 200 : 201);
  if (r.code === 'event_invalid') return apiError(422, 'donnees_invalides', r.reason);
  return failure(r);
}

// ------------------------------------------------------------------------------------------------ réglages du COMMAND CENTER
const settingsSchema = z
  .object({
    defaultCapacity: z.number().int().nullable(),
    maxOpenSignups: z.number().int(),
    recurrenceMaxCount: z.number().int(),
    squadMaxMembers: z.number().int(),
    defaultReminderOffsets: z.array(z.number().int()).max(6).optional(),
  })
  .strict();

/** GET — valeurs en vigueur (lecture : `events.view`, utile à l'assistant de création) ; aucune donnée de membre. */
export async function handleCommandSettingsGet(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    userLimit: { name: 'command-settings-read', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const s = await getOperationSettings(deps.prisma);
  return jsonResponse({
    settings: {
      defaultCapacity: s.defaultCapacity,
      maxOpenSignups: s.maxOpenSignups,
      recurrenceMaxCount: s.recurrenceMaxCount,
      squadMaxMembers: s.squadMaxMembers,
      defaultReminderOffsets: s.defaultReminderOffsets,
    },
    updatedBy: g.ctx.permissions.has('events.manage') ? s.updatedBy : null,
    updatedAt: g.ctx.permissions.has('events.manage') ? s.updatedAt : null,
  });
}

/** PUT — modifie les réglages (`events.manage`, rôle revérifié en direct). Valeurs bornées, audit sans contenu. */
export async function handleCommandSettingsSave(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.manage'],
    mutate: true,
    fresh: true,
    userLimit: { name: 'command-settings-save', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsSchema, 2048);
  if (!body.ok) return body.response;
  const r = await saveOperationSettings(deps.prisma, actorOf(g.ctx, g.ip), g.ctx.permissions, body.data);
  if (!r.ok)
    return r.code === 'forbidden'
      ? apiError(403, 'interdit', 'Droit insuffisant.')
      : apiError(422, 'donnees_invalides', r.message ?? 'Valeur invalide.');
  return jsonResponse({ settings: r.settings });
}
