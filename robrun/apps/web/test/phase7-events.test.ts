import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleAttendance,
  handleCancelEvent,
  handleCreateEvent,
  handleEventHistory,
  handleGetEvent,
  handleGetEventSettings,
  handleListEvents,
  handlePutEventSettings,
  handleRespondEvent,
  handleUpdateEvent,
} from '@/server/handlers/events';
import { GUILD_ID } from './helpers';
import { R as ROLES, call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
const ROLE_VIEW = '730000000000000001'; // events.view + events.respond
const ROLE_VIEW_ONLY = '730000000000000002'; // events.view seul
const ROLE_ORG = '730000000000000003'; // view + respond + create
const ROLE_UPD = '730000000000000004'; // view + respond + update
const ROLE_MGR = '730000000000000005'; // admin.access + events.manage
const ROLE_TARGET = '730000000000000006'; // ciblage
const CH_PUBLIC = '830000000000000001';
const CH_PRIVATE = '830000000000000002';
const V = 1n << 10n;

beforeEach(async () => {
  env = await setupPhase2();
  const db = env.deps.prisma;
  const grants: [string, string[]][] = [
    [ROLE_VIEW, ['events.view', 'events.respond']],
    [ROLE_VIEW_ONLY, ['events.view']],
    [ROLE_ORG, ['events.view', 'events.respond', 'events.create']],
    [ROLE_UPD, ['events.view', 'events.respond', 'events.update']],
    [ROLE_MGR, ['admin.access', 'events.manage']],
    [ROLE_TARGET, []],
  ];
  for (const [id, perms] of grants) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    if (perms.length) await db.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  env.fake.addChannel(CH_PUBLIC, 'general');
  env.fake.addChannel(CH_PRIVATE, 'etat-major', [
    { id: GUILD_ID, type: 0, allow: '0', deny: String(V) },
    { id: ROLE_TARGET, type: 0, allow: String(V), deny: '0' },
    { id: env.fake.application.id, type: 1, allow: String(V), deny: '0' },
  ]);
});

const future = () => {
  const d = new Date(Date.now() + 10 * 86_400_000);
  return `${d.toISOString().slice(0, 10)}T14:00`;
};
const base = () => ({ title: 'Raid du vendredi', startsAtLocal: future(), objective: 'Tenir le point', capacity: 2 });
const R = (path: string, s: LoginResult | null, method = 'GET', body?: unknown, extra: Parameters<typeof request>[1] = {}) =>
  request(path, {
    method,
    ...(s ? (method === 'GET' ? { cookie: s.cookie! } : call(s)) : {}),
    ...(body !== undefined ? { body } : {}),
    ...extra,
  });
const create = (s: LoginResult | null, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleCreateEvent(env.deps, R('/api/events', s, 'POST', body, extra));
const list = (s: LoginResult | null) => handleListEvents(env.deps, R('/api/events', s));
const respond = (s: LoginResult | null, id: string, response: string, extra: Parameters<typeof request>[1] = {}) =>
  handleRespondEvent(env.deps, R(`/api/events/${id}/respond`, s, 'POST', { response }, extra), id);
interface Ev {
  id: string;
  version: number;
  counts: { present: number };
  spotsLeft: number | null;
}
const created = async (res: Response) => {
  expect(res.status, await res.clone().text()).toBe(201);
  return (await json<{ event: Ev }>(res)).event;
};

describe('opérations : permissions et garde-fous HTTP', () => {
  it('401 sans session, 403 sans droit, CSRF et origine, schéma strict', async () => {
    const none = await member(env, 'sans', [ROLES.PROFILE]);
    const viewer = await member(env, 'lecteur', [ROLE_VIEW]);
    const org = await member(env, 'org', [ROLE_ORG]);
    expect((await list(null)).status).toBe(401);
    expect((await list(none.session)).status).toBe(403);
    expect((await create(null, base())).status).toBe(401);
    expect((await create(viewer.session, base())).status).toBe(403);
    expect((await create(org.session, base(), { csrf: 'faux' })).status).toBe(403);
    expect((await create(org.session, base(), { origin: 'https://evil.example' })).status).toBe(403);
    expect((await create(org.session, { ...base(), organizerId: 'x' })).status).toBe(400);
    expect((await create(org.session, { ...base(), inconnu: 1 })).status).toBe(400);
    expect((await create(org.session, { ...base(), startsAtLocal: '2020-01-01T10:00' })).status).toBe(422);
    expect((await create(org.session, { ...base(), title: '' })).status).toBe(422);
    const ev = await created(await create(org.session, base()));
    expect((await respond(null, ev.id, 'PRESENT')).status).toBe(401);
    const viewOnly = await member(env, 'lecture', [ROLE_VIEW_ONLY]);
    expect((await respond(viewOnly.session, ev.id, 'PRESENT')).status).toBe(403);
    expect((await respond(viewer.session, ev.id, 'PRESENT', { csrf: 'faux' })).status).toBe(403);
    expect((await respond(viewer.session, ev.id, 'PEUTETRE')).status).toBe(400);
    expect((await respond(viewer.session, 'pas-un-id', 'PRESENT')).status).toBe(400);
    expect((await handleGetEventSettings(env.deps, R('/api/admin/events', viewer.session))).status).toBe(403);
    expect((await handlePutEventSettings(env.deps, R('/api/admin/events', viewer.session, 'PUT', {}))).status).toBe(403);
  });

  it('répondre, changer d’avis, places limitées, détail et participants', async () => {
    const org = await member(env, 'org', [ROLE_ORG]);
    const a = await member(env, 'a', [ROLE_VIEW]);
    const b = await member(env, 'b', [ROLE_VIEW]);
    const c = await member(env, 'c', [ROLE_VIEW]);
    const ev = await created(await create(org.session, base()));
    expect((await respond(a.session, ev.id, 'PRESENT')).status).toBe(200);
    expect((await respond(b.session, ev.id, 'PRESENT')).status).toBe(200);
    const full = await respond(c.session, ev.id, 'PRESENT');
    expect(full.status).toBe(409);
    expect((await json<{ erreur: string }>(full)).erreur).toBe('operation_complete');
    expect((await respond(a.session, ev.id, 'ABSENT')).status).toBe(200);
    expect((await respond(c.session, ev.id, 'PRESENT')).status).toBe(200);
    const detail = await json<{ event: Ev; participants: { name: string; memberId?: string }[] }>(
      await handleGetEvent(env.deps, R(`/api/events/${ev.id}`, c.session), ev.id),
    );
    expect(detail.event.counts.present).toBe(2);
    expect(detail.participants.every((p) => p.memberId === undefined)).toBe(true); // pas d'identifiants pour un simple lecteur
    expect((await handleGetEvent(env.deps, R('/api/events/inconnuinconnuinconnu1', c.session), 'inconnu-invalide')).status).toBe(400);
  });
});

describe('opérations : gestion et confidentialité', () => {
  it('un organisateur gère SES opérations ; un autre créateur ne gère pas celles d’autrui ; events.update gère tout', async () => {
    const org1 = await member(env, 'org1', [ROLE_ORG]);
    const org2 = await member(env, 'org2', [ROLE_ORG]);
    const upd = await member(env, 'upd', [ROLE_UPD]);
    const ev = await created(await create(org1.session, base()));
    const patch = (s: LoginResult, body: unknown) => handleUpdateEvent(env.deps, R(`/api/events/${ev.id}`, s, 'PATCH', body), ev.id);
    const refused = await patch(org2.session, { expectedVersion: ev.version, capacity: 5 });
    expect(refused.status).toBe(404); // jamais 403 : n'indique pas l'existence
    // Avec `roleIds`, le droit de gérer est vérifié AVANT tout appel Discord : même 404, aucun indice d'existence.
    const refusedRoles = await patch(org2.session, { expectedVersion: ev.version, roleIds: [ROLE_TARGET] });
    expect(refusedRoles.status).toBe(404);
    expect(await json(refusedRoles)).toEqual(await json(refused));
    const ok = await patch(org1.session, { expectedVersion: ev.version, capacity: 5 });
    expect(ok.status).toBe(200);
    const stale = await patch(org1.session, { expectedVersion: ev.version, capacity: 6 });
    expect(stale.status).toBe(409);
    const next = (await json<{ event: Ev }>(ok)).event;
    expect((await patch(upd.session, { expectedVersion: next.version, startsAtLocal: future() })).status).toBe(200);
    expect((await patch(org1.session, { expectedVersion: 1 })).status).toBe(400); // aucune modification demandée
  });

  it('une opération réservée à un rôle est invisible (404) des autres ; l’annulation est refusée aux non-gestionnaires', async () => {
    const org = await member(env, 'org', [ROLE_ORG]);
    const target = await member(env, 'cible', [ROLE_VIEW, ROLE_TARGET]);
    const other = await member(env, 'autre', [ROLE_VIEW]);
    const ev = await created(await create(org.session, { ...base(), roleIds: [ROLE_TARGET] }));
    const seen = async (s: LoginResult) => (await json<{ events: Ev[] }>(await list(s))).events.length;
    expect(await seen(target.session)).toBe(1);
    expect(await seen(other.session)).toBe(0);
    expect((await respond(other.session, ev.id, 'PRESENT')).status).toBe(404);
    expect((await handleGetEvent(env.deps, R(`/api/events/${ev.id}`, other.session), ev.id)).status).toBe(404);
    const cancel = (s: LoginResult) =>
      handleCancelEvent(env.deps, R(`/api/events/${ev.id}/cancel`, s, 'POST', { expectedVersion: ev.version }), ev.id);
    expect((await cancel(other.session)).status).toBe(403); // permission requise, indépendante de l'opération
    expect((await cancel(org.session)).status).toBe(200);
    expect((await respond(target.session, ev.id, 'PRESENT')).status).toBe(409);
  });

  it('publication Discord : salon requis, salon public refusé pour une opération ciblée, Discord indisponible = 503', async () => {
    const org = await member(env, 'org', [ROLE_ORG]);
    const mgr = await member(env, 'mgr', [ROLE_MGR]);
    const withPub = { ...base(), publishToDiscord: true };
    expect((await create(org.session, withPub)).status).toBe(409); // aucun salon configuré
    const put = (s: LoginResult, body: unknown) => handlePutEventSettings(env.deps, R('/api/admin/events', s, 'PUT', body));
    expect((await put(mgr.session, { channelId: CH_PUBLIC, extra: 1 })).status).toBe(400);
    expect((await put(mgr.session, { reminderOffsets: [7] })).status).toBe(422);
    expect((await put(mgr.session, { channelId: CH_PUBLIC, reminderOffsets: [60] })).status).toBe(200);
    const targeted = await create(org.session, { ...withPub, roleIds: [ROLE_TARGET] });
    expect(targeted.status).toBe(409);
    expect((await json<{ erreur: string }>(targeted)).erreur).toBe('publication_discord_refusee');
    expect(await env.deps.prisma.clanEvent.count()).toBe(0);
    const ok = await created(await create(org.session, withPub));
    expect(await env.deps.prisma.clanEventDiscord.count({ where: { eventId: ok.id } })).toBe(1);
    env.fake.down = true;
    expect((await create(org.session, withPub)).status).toBe(503);
    env.fake.down = false;
  });

  it('présences : seulement après le début, par un gestionnaire ; historique et suivi', async () => {
    const org = await member(env, 'org', [ROLE_ORG]);
    const a = await member(env, 'a', [ROLE_VIEW]);
    const ev = await created(await create(org.session, base()));
    await respond(a.session, ev.id, 'PRESENT');
    const att = (s: LoginResult) =>
      handleAttendance(
        env.deps,
        R(`/api/events/${ev.id}/attendance`, s, 'POST', { entries: [{ memberId: a.id, attendance: 'ATTENDED' }] }),
        ev.id,
      );
    expect((await att(org.session)).status).toBe(409); // pas commencée
    expect((await att(a.session)).status).toBe(403);
    const past = new Date(Date.now() - 4 * 3_600_000);
    await env.deps.prisma
      .$executeRaw`UPDATE "ClanEvent" SET "startsAt" = ${past}, "endsAt" = ${new Date(past.getTime() + 3_600_000)} WHERE id = ${ev.id}`;
    expect((await att(org.session)).status).toBe(200);
    const hist = await json<{ events: Ev[]; mine: { attended: number }; members?: unknown }>(
      await handleEventHistory(env.deps, R('/api/events/history', a.session)),
    );
    expect(hist.events).toHaveLength(1);
    expect(hist.mine.attended).toBe(1);
    expect(hist.members).toBeUndefined(); // le suivi par membre est réservé à events.update
  });
});
