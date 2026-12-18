import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleCommandAssets,
  handleCommandMembers,
  handleMyPreparation,
  handleOperationCreate,
  handleTeamReadiness,
} from '@/server/handlers/command';
import { R as ROLES, call, json, member, request, setupPhase2, type Env } from './phase2-helpers';

let env: Env;
const ROLE_VIEW = '740000000000000011'; // events.view seul
const ROLE_LEAD = '740000000000000012'; // events.update + members.view
const ROLE_UPDATE_ONLY = '740000000000000013'; // events.update sans members.view
const ROLE_CREATE = '740000000000000014'; // events.create

beforeEach(async () => {
  env = await setupPhase2();
  const db = env.deps.prisma;
  for (const [id, perms] of [
    [ROLE_VIEW, ['events.view']],
    [ROLE_LEAD, ['events.view', 'events.update', 'members.view']],
    [ROLE_UPDATE_ONLY, ['events.view', 'events.update']],
    [ROLE_CREATE, ['events.view', 'events.respond', 'events.create']],
  ] as [string, string[]][]) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    await db.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  await db.gameAsset.create({
    data: { slug: 'asset-test-1', nameEn: 'Test Rifle', nameFr: 'Fusil de test', category: 'weapon', variantRank: 0 } as never,
  });
});

describe('COMMAND CENTER : sélecteurs', () => {
  it('assets : 401 sans session, 403 sans events.view, renvoie id/label/catégorie seulement', async () => {
    expect((await handleCommandAssets(env.deps, request('/api/command/assets?q=fusil'))).status).toBe(401);
    const none = await member(env, 'sans', [ROLES.PROFILE]);
    expect((await handleCommandAssets(env.deps, request('/api/command/assets?q=fusil', { cookie: none.session.cookie! }))).status).toBe(
      403,
    );
    const viewer = await member(env, 'lecteur', [ROLE_VIEW]);
    const res = await handleCommandAssets(env.deps, request('/api/command/assets?q=fusil', { cookie: viewer.session.cookie! }));
    expect(res.status).toBe(200);
    const body = await json<{ assets: Record<string, unknown>[] }>(res);
    expect(body.assets.length).toBeGreaterThan(0);
    expect(Object.keys(body.assets[0]!).sort()).toEqual(['category', 'id', 'label', 'variantRank']);
    expect(
      (await handleCommandAssets(env.deps, request('/api/command/assets?q=fusil&x=1', { cookie: viewer.session.cookie! }))).status,
    ).toBe(400);
    const c = { cookie: viewer.session.cookie! };
    expect((await handleCommandAssets(env.deps, request('/api/command/assets', c))).status).toBe(400);
    expect((await handleCommandAssets(env.deps, request('/api/command/assets?q=fusil&slug=x', c))).status).toBe(400);
    const one = await json<{ assets: { id: string }[] }>(
      await handleCommandAssets(env.deps, request('/api/command/assets?slug=inconnu-xyz', c)),
    );
    expect(one.assets).toEqual([]);
  });

  it('membres : exige events.update ET members.view, ne renvoie que id + nom', async () => {
    expect((await handleCommandMembers(env.deps, request('/api/command/members'))).status).toBe(401);
    const viewer = await member(env, 'lecteur', [ROLE_VIEW]);
    expect((await handleCommandMembers(env.deps, request('/api/command/members', { cookie: viewer.session.cookie! }))).status).toBe(403);
    const half = await member(env, 'mi-chemin', [ROLE_UPDATE_ONLY]);
    expect((await handleCommandMembers(env.deps, request('/api/command/members', { cookie: half.session.cookie! }))).status).toBe(403);
    const lead = await member(env, 'chef', [ROLE_LEAD]);
    const res = await handleCommandMembers(env.deps, request('/api/command/members?q=lecteur', { cookie: lead.session.cookie! }));
    expect(res.status).toBe(200);
    const body = await json<{ members: Record<string, unknown>[] }>(res);
    expect(body.members.length).toBeGreaterThan(0);
    for (const m of body.members) expect(Object.keys(m).sort()).toEqual(['id', 'name']);
    expect(
      (await handleCommandMembers(env.deps, request('/api/command/members?q=' + 'a'.repeat(41), { cookie: lead.session.cookie! }))).status,
    ).toBe(400);
  });

  it('ma préparation : 401/403, DTO du lecteur ; synthèse collective : 404 pour un simple membre, identifiant validé', async () => {
    expect((await handleMyPreparation(env.deps, request('/api/command/preparation'))).status).toBe(401);
    const none = await member(env, 'sans', [ROLES.PROFILE]);
    expect((await handleMyPreparation(env.deps, request('/api/command/preparation', { cookie: none.session.cookie! }))).status).toBe(403);
    const viewer = await member(env, 'lecteur', [ROLE_VIEW]);
    const res = await handleMyPreparation(env.deps, request('/api/command/preparation', { cookie: viewer.session.cookie! }));
    expect(res.status).toBe(200);
    expect((await json<{ preparation: { next: unknown; gear: unknown[] } }>(res)).preparation).toMatchObject({ next: null, gear: [] });
    expect(
      (await handleTeamReadiness(env.deps, request('/api/command/operations/x/readiness', { cookie: viewer.session.cookie! }), 'x')).status,
    ).toBe(400);
    const id = 'c' + 'a'.repeat(24);
    expect(
      (await handleTeamReadiness(env.deps, request(`/api/command/operations/${id}/readiness`, { cookie: viewer.session.cookie! }), id))
        .status,
    ).toBe(404);
    expect((await handleTeamReadiness(env.deps, request(`/api/command/operations/${id}/readiness`), id)).status).toBe(401);
  });

  it('création guidée : 401/403, CSRF, brouillon jamais publié, plan et opération créés ensemble', async () => {
    const lead = await member(env, 'chef', [ROLE_CREATE]);
    const viewer = await member(env, 'lecteur', [ROLE_VIEW]);
    const body = {
      event: { title: 'Convoi', startsAtLocal: `${new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10)}T20:00` },
      plan: { kind: 'transport', objectives: [{ label: 'Livrer', isMain: true }] },
      state: 'DRAFT',
    };
    const post = (s: typeof lead, b: unknown, extra: Parameters<typeof request>[1] = {}) =>
      handleOperationCreate(env.deps, request('/api/command/operations', { method: 'POST', ...call(s.session), body: b, ...extra }));
    expect((await handleOperationCreate(env.deps, request('/api/command/operations', { method: 'POST', body }))).status).toBe(401);
    expect((await post(viewer, body)).status).toBe(403);
    expect(
      (await handleOperationCreate(env.deps, request('/api/command/operations', { method: 'POST', cookie: lead.session.cookie!, body })))
        .status,
    ).toBe(403);
    expect((await post(lead, { ...body, surprise: 1 })).status).toBe(400);
    expect((await post(lead, { ...body, publishToDiscord: true })).status).toBe(422);
    const ok = await post(lead, body);
    expect(ok.status, await ok.clone().text()).toBe(201);
    const { eventId } = await json<{ eventId: string }>(ok);
    expect(await env.deps.prisma.operationPlan.findUnique({ where: { eventId }, select: { lifecycle: true } })).toEqual({
      lifecycle: 'DRAFT',
    });
    expect(await env.deps.prisma.clanEventDiscord.count({ where: { eventId } })).toBe(0);
  });
});
