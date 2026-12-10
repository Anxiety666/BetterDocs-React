import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleCancelDeparture,
  handleGetDepartures,
  handlePlanDeparture,
  handlePutDepartureSettings,
  handleUpdateDeparture,
} from '@/server/handlers/departures';
import { call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
const ROLE_PLAN = '730000000000000101'; // departures.plan
const ROLE_OPS = '730000000000000102'; // events.create + update + manage (pas departures.plan)
const CH = '830000000000000101';
const db = () => env.deps.prisma;

beforeEach(async () => {
  env = await setupPhase2();
  for (const [id, perms] of [
    [ROLE_PLAN, ['departures.plan', 'events.view']],
    [ROLE_OPS, ['events.view', 'events.create', 'events.update', 'events.manage']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  env.fake.addChannel(CH, 'departs');
});

const future = (days = 10, time = '20:30') => `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T${time}`;
const R = (path: string, s: LoginResult | null, method = 'GET', body?: unknown, extra: Parameters<typeof request>[1] = {}) =>
  request(path, {
    method,
    ...(s ? (method === 'GET' ? { cookie: s.cookie! } : call(s)) : {}),
    ...(body !== undefined ? { body } : {}),
    ...extra,
  });
const plan = (s: LoginResult | null, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handlePlanDeparture(env.deps, R('/api/departures', s, 'POST', body, extra));
interface Dep {
  eventId: string;
  version: number;
  serverName: string | null;
  status: string;
}
const planned = async (s: LoginResult, body: unknown = { startsAtLocal: future() }) => {
  const res = await plan(s, body);
  expect(res.status, await res.clone().text()).toBe(201);
  return (await json<{ departure: Dep }>(res)).departure;
};

describe('départ collectif : garde-fous HTTP', () => {
  it('401 sans session, 403 sans departures.plan (même avec events.create/update/manage), CSRF, origine, schéma strict', async () => {
    const ops = await member(env, 'ops', [ROLE_OPS]);
    const planner = await member(env, 'planner', [ROLE_PLAN]);
    expect((await plan(null, { startsAtLocal: future() })).status).toBe(401);
    expect((await handleGetDepartures(env.deps, R('/api/departures', null))).status).toBe(401);
    expect((await plan(ops.session, { startsAtLocal: future() })).status).toBe(403);
    expect((await handleGetDepartures(env.deps, R('/api/departures', ops.session))).status).toBe(403);
    expect((await plan(planner.session, { startsAtLocal: future() }, { csrf: 'faux' })).status).toBe(403);
    expect((await plan(planner.session, { startsAtLocal: future() }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await plan(planner.session, { startsAtLocal: future(), inconnu: 1 })).status).toBe(400);
    expect((await plan(planner.session, { startsAtLocal: future(), region: 'ASIE' })).status).toBe(400);
    expect((await plan(planner.session, { startsAtLocal: '2020-01-01T10:00' })).status).toBe(422);
    expect((await plan(planner.session, { startsAtLocal: 'demain' })).status).toBe(422);
    expect((await plan(planner.session, { startsAtLocal: future(), serverName: 'x'.repeat(81) })).status).toBe(422);
    expect(await db().wipeDeparture.count()).toBe(0);
    const put = (s: LoginResult, body: unknown) => handlePutDepartureSettings(env.deps, R('/api/departures/settings', s, 'PUT', body));
    expect((await put(ops.session, {})).status).toBe(403);
  });

  it('planifier, lire, doublon refusé, modifier le serveur et la date (version), annuler', async () => {
    const planner = await member(env, 'planner', [ROLE_PLAN]);
    const d = await planned(planner.session, { startsAtLocal: future(), message: 'Soyez à l’heure' });
    expect(d.serverName).toBeNull();
    expect((await plan(planner.session, { startsAtLocal: future(12) })).status).toBe(409);
    const got = await json<{ next: Dep | null; history: Dep[]; offsets: unknown[] }>(
      await handleGetDepartures(env.deps, R('/api/departures', planner.session)),
    );
    expect(got.next?.eventId).toBe(d.eventId);
    expect(got.offsets).toHaveLength(6);
    const patch = (body: unknown, extra: Parameters<typeof request>[1] = {}) =>
      handleUpdateDeparture(env.deps, R(`/api/departures/${d.eventId}`, planner.session, 'PATCH', body, extra), d.eventId);
    expect((await patch({ serverName: 'EU 12' }, { csrf: 'faux' })).status).toBe(403);
    expect((await patch({ expectedVersion: d.version })).status).toBe(422); // aucune modification
    const ok = await patch({ expectedVersion: d.version, serverName: 'EU Solo 12' });
    expect(ok.status).toBe(200);
    expect((await db().wipeDeparture.findUniqueOrThrow({ where: { eventId: d.eventId } })).serverName).toBe('EU Solo 12');
    const moved = await patch({ expectedVersion: d.version, startsAtLocal: future(11, '21:00') });
    expect(moved.status).toBe(200);
    const stale = await patch({ expectedVersion: d.version, startsAtLocal: future(13, '21:00') });
    expect(stale.status).toBe(409);
    expect((await json<{ erreur: string }>(stale)).erreur).toBe('conflit_version');
    const cur = (await json<{ departure: Dep }>(moved)).departure;
    const cancel = (version: number) =>
      handleCancelDeparture(
        env.deps,
        R(`/api/departures/${d.eventId}/cancel`, planner.session, 'POST', { expectedVersion: version }),
        d.eventId,
      );
    expect((await cancel(cur.version)).status).toBe(200);
    expect((await cancel(cur.version)).status).toBe(409);
    expect((await db().wipeDeparture.findUniqueOrThrow({ where: { eventId: d.eventId } })).status).toBe('CANCELLED');
    expect((await plan(planner.session, { startsAtLocal: future(14) })).status).toBe(201);
    // Jamais de contenu libre dans l'audit.
    const audits = JSON.stringify(await db().auditLog.findMany({ where: { action: { startsWith: 'departure.' } } }));
    expect(audits).not.toContain('EU Solo 12');
    expect(audits).not.toContain('Soyez à l’heure');
  });

  it('droit retiré en cours de session = refus immédiat ; aucune écriture financière ni session', async () => {
    const planner = await member(env, 'planner', [ROLE_PLAN]);
    const sessions = await db().gameSession.count();
    await planned(planner.session);
    await db().rolePermission.deleteMany({ where: { roleId: ROLE_PLAN, permission: 'departures.plan' } });
    await db().user.updateMany({ data: { rolesVerifiedAt: null } });
    expect((await plan(planner.session, { startsAtLocal: future(20) })).status).toBe(403);
    expect(await db().gameSession.count()).toBe(sessions);
    expect(await db().contribution.count()).toBe(0);
    expect(await db().wipeRequest.count()).toBe(0);
  });

  it('réglages : salon contrôlé, délais validés ; rôle non mentionnable refusé ; Discord indisponible = 503', async () => {
    const planner = await member(env, 'planner', [ROLE_PLAN]);
    const put = (body: unknown) => handlePutDepartureSettings(env.deps, R('/api/departures/settings', planner.session, 'PUT', body));
    expect((await put({ reminderOffsets: [7] })).status).toBe(422);
    expect((await put({ channelId: '1', reminderOffsets: [5, 0] })).status).toBe(400);
    expect((await put({ channelId: '830000000000009999' })).status).toBe(409); // salon inconnu
    expect((await put({ channelId: CH, reminderOffsets: [60, 5, 0] })).status).toBe(200);
    const s = await db().wipeSettings.findUniqueOrThrow({ where: { id: 'wipe' } });
    expect(s.channelId).toBe(CH);
    expect([...s.reminderOffsets].sort((a, b) => b - a)).toEqual([60, 5, 0]);
    env.fake.addRole('730000000000000199', 'Fermé', 3);
    expect((await plan(planner.session, { startsAtLocal: future(), mentionRoleId: '730000000000000199' })).status).toBe(409);
    expect(await db().wipeDeparture.count()).toBe(0);
    const d = await planned(planner.session);
    expect(await db().clanEventDiscord.count({ where: { eventId: d.eventId } })).toBe(1);
    expect(
      (await db().clanEventReminder.findMany({ where: { eventId: d.eventId } })).map((r) => r.offsetMinutes).sort((a, b) => b - a),
    ).toEqual([60, 5, 0]);
    env.fake.down = true;
    expect((await put({ channelId: CH })).status).toBe(503);
    env.fake.down = false;
  });
});
