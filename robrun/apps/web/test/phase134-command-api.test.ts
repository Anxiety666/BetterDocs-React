import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleAvailabilityAdd,
  handleAvailabilityGet,
  handleAvailabilityTeam,
  handleCommandCalendar,
  handleCommandIcs,
  handleCommandOverview,
  handleMissionCreate,
  handleMissionList,
  handleMissionUpdate,
  handleOperationAction,
  handleOperationPlanGet,
  handleOperationPlanSave,
  handleSquadSave,
  handleWipePrep,
} from '@/server/handlers/command';
import { handleCreateEvent } from '@/server/handlers/events';
import { R as ROLES, call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
const ROLE_VIEW = '740000000000000001'; // events.view + events.respond
const ROLE_LEAD = '740000000000000002'; // view + respond + create + update
const ROLE_TARGET = '740000000000000003';

beforeEach(async () => {
  env = await setupPhase2();
  const db = env.deps.prisma;
  for (const [id, perms] of [
    [ROLE_VIEW, ['events.view', 'events.respond']],
    [ROLE_LEAD, ['events.view', 'events.respond', 'events.create', 'events.update']],
    [ROLE_TARGET, []],
  ] as [string, string[]][]) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    if (perms.length) await db.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
});

const R = (path: string, s: LoginResult | null, method = 'GET', body?: unknown, extra: Parameters<typeof request>[1] = {}) =>
  request(path, {
    method,
    ...(s ? (method === 'GET' ? { cookie: s.cookie! } : call(s)) : {}),
    ...(body !== undefined ? { body } : {}),
    ...extra,
  });
const future = () => `${new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)}T20:00`;

async function mkEvent(s: LoginResult, extra: Record<string, unknown> = {}): Promise<string> {
  const res = await handleCreateEvent(env.deps, R('/api/events', s, 'POST', { title: 'Convoi', startsAtLocal: future(), ...extra }));
  expect(res.status, await res.clone().text()).toBe(201);
  return (await json<{ event: { id: string } }>(res)).event.id;
}

describe('COMMAND CENTER : garde-fous HTTP', () => {
  it('401 sans session, 403 sans droit, CSRF/origine sur les écritures, schéma strict', async () => {
    const none = await member(env, 'sans', [ROLES.PROFILE]);
    const viewer = await member(env, 'lecteur', [ROLE_VIEW]);
    const lead = await member(env, 'chef', [ROLE_LEAD]);
    expect((await handleCommandOverview(env.deps, R('/api/command/overview', null))).status).toBe(401);
    expect((await handleCommandOverview(env.deps, R('/api/command/overview', none.session))).status).toBe(403);
    expect((await handleCommandCalendar(env.deps, R('/api/command/calendar', viewer.session))).status).toBe(200);
    expect((await handleCommandCalendar(env.deps, R('/api/command/calendar?view=annee', viewer.session))).status).toBe(400);
    expect((await handleCommandIcs(env.deps, R('/api/command/ics', null))).status).toBe(401);
    const ics = await handleCommandIcs(env.deps, R('/api/command/ics', viewer.session));
    expect(ics.headers.get('content-type')).toContain('text/calendar');
    // écritures
    const slot = { kind: 'WEEKLY', weekday: 5, startMinute: 1140, endMinute: 1320 };
    expect((await handleAvailabilityAdd(env.deps, R('/api/command/availability', null, 'POST', slot))).status).toBe(401);
    expect(
      (await handleAvailabilityAdd(env.deps, R('/api/command/availability', viewer.session, 'POST', slot, { csrf: 'faux' }))).status,
    ).toBe(403);
    expect(
      (
        await handleAvailabilityAdd(
          env.deps,
          R('/api/command/availability', viewer.session, 'POST', slot, { origin: 'https://evil.example' }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await handleAvailabilityAdd(env.deps, R('/api/command/availability', viewer.session, 'POST', { ...slot, inconnu: 1 }))).status,
    ).toBe(400);
    expect((await handleAvailabilityAdd(env.deps, R('/api/command/availability', viewer.session, 'POST', slot))).status).toBe(201);
    expect(
      (await handleSquadSave(env.deps, R('/api/command/squads', viewer.session, 'POST', { name: 'Faucons', kind: 'PERMANENT' }), null))
        .status,
    ).toBe(403);
    expect(
      (await handleSquadSave(env.deps, R('/api/command/squads', lead.session, 'POST', { name: 'Faucons', kind: 'PERMANENT' }), null))
        .status,
    ).toBe(201);
    expect((await handleAvailabilityTeam(env.deps, R('/api/command/availability/team', viewer.session))).status).toBe(403);
    expect((await handleAvailabilityTeam(env.deps, R('/api/command/availability/team', lead.session))).status).toBe(200);
  });

  it('la disponibilité d’un membre n’est jamais lisible par un autre membre', async () => {
    const a = await member(env, 'a', [ROLE_VIEW]);
    const b = await member(env, 'b', [ROLE_VIEW]);
    await handleAvailabilityAdd(
      env.deps,
      R('/api/command/availability', a.session, 'POST', { kind: 'WEEKLY', weekday: 1, startMinute: 600, endMinute: 720, note: 'secret-a' }),
    );
    const mine = await json<{ mine: { slots: unknown[] } }>(
      await handleAvailabilityGet(env.deps, R('/api/command/availability', b.session)),
    );
    expect(mine.mine.slots).toHaveLength(0);
  });
});

describe('COMMAND CENTER : opérations et plan', () => {
  it('plan : 404 pour une opération ciblée invisible, écriture réservée aux gestionnaires, version optimiste', async () => {
    const lead = await member(env, 'chef', [ROLE_LEAD]);
    const viewer = await member(env, 'lecteur', [ROLE_VIEW]);
    const open = await mkEvent(lead.session);
    const save = (s: LoginResult, id: string, body: unknown) =>
      handleOperationPlanSave(env.deps, R(`/api/command/operations/${id}`, s, 'PUT', body), id);
    expect((await save(viewer.session, open, { expectedVersion: null, kind: 'heist' })).status).toBe(404);
    expect((await save(lead.session, open, { expectedVersion: null, kind: 'heist', briefing: 'Rendez-vous 20h' })).status).toBe(200);
    expect((await save(lead.session, open, { expectedVersion: null, kind: 'heist' })).status).toBe(409);
    expect((await save(lead.session, open, { expectedVersion: 1, kind: 'inconnue' })).status).toBe(422);
    expect((await save(lead.session, open, { expectedVersion: 1, budgetEstimate: '1e9' })).status).toBe(400);
    const view = await json<{ plan: { briefing: string; budgetEstimate: string | null; canManage: boolean } }>(
      await handleOperationPlanGet(env.deps, R(`/api/command/operations/${open}`, viewer.session), open),
    );
    expect(view.plan.briefing).toBe('Rendez-vous 20h');
    expect(view.plan.canManage).toBe(false);
    expect(view.plan.budgetEstimate).toBeNull();
    // un id mal formé = 400 ; inconnu = 404
    expect((await handleOperationPlanGet(env.deps, R('/api/command/operations/x', viewer.session), 'x')).status).toBe(400);
    expect(
      (
        await handleOperationPlanGet(
          env.deps,
          R('/api/command/operations/abcdefghijklmnopqrstuvwxy', viewer.session),
          'abcdefghijklmnopqrstuvwxy',
        )
      ).status,
    ).toBe(404);
  });

  it('actions : changement d’état, DONE refusé avant le début, schéma strict', async () => {
    const lead = await member(env, 'chef', [ROLE_LEAD]);
    const id = await mkEvent(lead.session);
    await handleOperationPlanSave(env.deps, R(`/api/command/operations/${id}`, lead.session, 'PUT', { expectedVersion: null }), id);
    await env.deps.prisma.operationPlan.update({ where: { eventId: id }, data: { lifecycle: 'PLANNED' } });
    const act = (s: LoginResult, body: unknown) =>
      handleOperationAction(env.deps, R(`/api/command/operations/${id}/actions`, s, 'POST', body), id);
    expect((await act(lead.session, { action: 'lifecycle', to: 'REGISTRATION' })).status).toBe(200);
    expect((await act(lead.session, { action: 'lifecycle', to: 'DONE' })).status).toBe(409);
    expect((await act(lead.session, { action: 'lifecycle', to: 'CANCELLED' })).status).toBe(409);
    expect((await act(lead.session, { action: 'lifecycle', to: 'N_IMPORTE_QUOI' })).status).toBe(400);
    expect((await act(lead.session, { action: 'debrief', lessons: 'x' })).status).toBe(409); // pas commencée
    expect((await act(lead.session, { action: 'series', rule: 'WEEKLY', count: 2 })).status).toBe(201);
  });

  it('aucune expérience n’est attribuée par les missions ni les inscriptions', async () => {
    const lead = await member(env, 'chef', [ROLE_LEAD]);
    const m = await member(env, 'm', [ROLE_VIEW]);
    const target = await env.deps.prisma.user.findFirst({ where: { username: 'm' } });
    const created = await handleMissionCreate(
      env.deps,
      R('/api/command/missions', lead.session, 'POST', { title: 'Réunir le carburant', assigneeUserId: target!.id }),
    );
    expect(created.status).toBe(201);
    const { id } = await json<{ id: string }>(created);
    const list = await json<{ missions: { id: string; version: number }[] }>(
      await handleMissionList(env.deps, R('/api/command/missions?scope=mine', m.session)),
    );
    expect(list.missions.map((x) => x.id)).toEqual([id]);
    const upd = (s: LoginResult, body: unknown) => handleMissionUpdate(env.deps, R(`/api/command/missions/${id}`, s, 'PATCH', body), id);
    expect((await upd(m.session, { expectedVersion: 1, status: 'DONE' })).status).toBe(200);
    expect((await upd(m.session, { expectedVersion: 1, status: 'TODO' })).status).toBe(409);
    expect((await upd(m.session, { expectedVersion: 2, title: 'Détourné' })).status).toBe(403);
    expect(await env.deps.prisma.xpEvent.count()).toBe(0);
  });

  it('préparation du Wipe : lecture seule, aucun départ = rien d’inventé', async () => {
    const viewer = await member(env, 'lecteur', [ROLE_VIEW]);
    const res = await handleWipePrep(env.deps, R('/api/command/wipe', viewer.session));
    expect(res.status).toBe(200);
    expect((await json<{ next: unknown }>(res)).next).toBeNull();
  });
});
