import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleAdminAction,
  handleAdminListRequests,
  handleAdminOverview,
  handleAdminSimulate,
  handleCancelOwnRequest,
  handleCreateRequest,
  handleListOwnRequests,
  handleOwnExport,
  handlePutSettings,
  handleResolveSettings,
} from '@/server/handlers/privacy';
import { R, call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
const ROLE_PRIV = '710000000000000030'; // admin.access + privacy.manage
const ROLE_ADMIN_ONLY = '710000000000000031'; // admin.access seul

beforeEach(async () => {
  env = await setupPhase2();
  const owner = env.deps.prisma;
  for (const [id, perms] of [
    [ROLE_PRIV, ['admin.access', 'privacy.manage']],
    [ROLE_ADMIN_ONLY, ['admin.access']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
    await owner.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
    await owner.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
});

const create = (s: LoginResult | null, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleCreateRequest(env.deps, request('/api/privacy/requests', { method: 'POST', ...(s ? call(s) : {}), body, ...extra }));
const action = (s: LoginResult | null, id: string, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleAdminAction(env.deps, request(`/api/admin/privacy/requests/${id}`, { method: 'PATCH', ...(s ? call(s) : {}), body, ...extra }), id);

describe('espace personnel : accès et isolation', () => {
  it('401 sans session, CSRF obligatoire, origine contrôlée', async () => {
    expect((await handleOwnExport(env.deps, request('/api/privacy/export'))).status).toBe(401);
    expect((await handleListOwnRequests(env.deps, request('/api/privacy/requests'))).status).toBe(401);
    expect((await create(null, { type: 'ACCESS' })).status).toBe(401);
    const m = await member(env, 'alice', [R.PROFILE]);
    expect((await create({ ...m.session, csrf: null }, { type: 'ACCESS' })).status).toBe(403);
    expect((await create(m.session, { type: 'ACCESS' }, { origin: 'https://evil.test' })).status).toBe(403);
  });
  it('un simple membre (sans droit d’administration) peut exercer ses droits', async () => {
    const m = await member(env, 'alice', [R.PROFILE]);
    const res = await create(m.session, { type: 'RECTIFICATION', message: 'Mon pseudo est faux' });
    expect(res.status).toBe(201);
    const exp = await handleOwnExport(env.deps, request('/api/privacy/export', { cookie: m.session.cookie! }));
    expect(exp.status).toBe(200);
    expect(exp.headers.get('cache-control')).toMatch(/no-store/);
    expect(exp.headers.get('content-disposition')).toMatch(/attachment/);
  });
  it("l'identité vient de la session : le corps ne peut pas viser un autre membre ; champs inconnus refusés", async () => {
    const a = await member(env, 'alice', [R.PROFILE]);
    const b = await member(env, 'bob', [R.PROFILE]);
    expect((await create(a.session, { type: 'ERASURE', subjectDiscordId: b.id })).status).toBe(400);
    expect((await create(a.session, { type: 'ERASURE' })).status).toBe(201);
    const listB = await json<{ requests: unknown[] }>(
      await handleListOwnRequests(env.deps, request('/api/privacy/requests', { cookie: b.session.cookie! })),
    );
    expect(listB.requests).toHaveLength(0);
    const req = await env.deps.prisma.privacyRequest.findFirstOrThrow();
    expect(req.subjectDiscordId).toBe(a.id);
  });
  it("l'export ne contient que les données de la personne (pas celles des autres)", async () => {
    const a = await member(env, 'alice', [R.PROFILE], { globalName: 'Alice Unique' });
    await member(env, 'bob', [R.PROFILE], { globalName: 'Bob Secret' });
    const text = await (await handleOwnExport(env.deps, request('/api/privacy/export', { cookie: a.session.cookie! }))).text();
    expect(text).toContain(a.id);
    expect(text).not.toContain('Bob Secret');
  });
  it('une demande du même type ne peut pas être doublée ; type invalide refusé ; annulation de la demande d’autrui impossible', async () => {
    const a = await member(env, 'alice', [R.PROFILE]);
    const b = await member(env, 'bob', [R.PROFILE]);
    const first = await json<{ request: { id: string } }>(await create(a.session, { type: 'ACCESS' }));
    expect((await create(a.session, { type: 'ACCESS' })).status).toBe(409);
    expect((await create(a.session, { type: 'SUPPRIMER_TOUT' })).status).toBe(400);
    const cancelB = await handleCancelOwnRequest(
      env.deps,
      request(`/api/privacy/requests/${first.request.id}/cancel`, { method: 'POST', ...call(b.session), body: {} }),
      first.request.id,
    );
    expect(cancelB.status).toBeGreaterThanOrEqual(400);
    expect((await env.deps.prisma.privacyRequest.findFirstOrThrow()).status).toBe('RECEIVED');
  });
});

describe('administration : permission dédiée', () => {
  it('403 sans privacy.manage (même administrateur), 401 sans session', async () => {
    const adm = await member(env, 'admin', [ROLE_ADMIN_ONLY]);
    const none = await member(env, 'alice', [R.PROFILE]);
    expect((await handleAdminOverview(env.deps, request('/api/admin/privacy/overview'))).status).toBe(401);
    expect((await handleAdminOverview(env.deps, request('/api/admin/privacy/overview', { cookie: adm.session.cookie! }))).status).toBe(403);
    expect((await handleAdminListRequests(env.deps, request('/api/admin/privacy/requests', { cookie: none.session.cookie! }))).status).toBe(
      403,
    );
    expect((await action(adm.session, 'x'.repeat(25), { action: 'acknowledge' })).status).toBe(403);
    expect(
      (await handlePutSettings(env.deps, request('/api/admin/privacy/settings', { method: 'PUT', ...call(adm.session), body: {} }))).status,
    ).toBe(403);
  });
  it('un administrateur autorisé voit la vue d’ensemble et simule sans rien modifier', async () => {
    const a = await member(env, 'alice', [R.PROFILE]);
    const p = await member(env, 'priv', [ROLE_PRIV]);
    const c = await json<{ request: { id: string } }>(await create(a.session, { type: 'ERASURE' }));
    expect((await handleAdminOverview(env.deps, request('/api/admin/privacy/overview', { cookie: p.session.cookie! }))).status).toBe(200);
    const sim = await handleAdminSimulate(
      env.deps,
      request(`/api/admin/privacy/requests/${c.request.id}/simulate`, { cookie: p.session.cookie! }),
      c.request.id,
    );
    expect(sim.status).toBe(200);
    expect(await env.deps.prisma.user.count({ where: { discordId: a.id } })).toBe(1);
  });
  it('simulation et export administrateur : rôle retiré sur Discord = refus immédiat (vérification en direct), et trace écrite avant la lecture', async () => {
    const a = await member(env, 'alice', [R.PROFILE]);
    const p = await member(env, 'priv', [ROLE_PRIV]);
    const c = await json<{ request: { id: string } }>(await create(a.session, { type: 'ERASURE' }));
    const url = `/api/admin/privacy/requests/${c.request.id}/simulate`;
    expect((await handleAdminSimulate(env.deps, request(url, { cookie: p.session.cookie! }), c.request.id)).status).toBe(200);
    expect(await env.deps.prisma.privacyLog.count({ where: { kind: 'erasure.simulated', requestId: c.request.id } })).toBe(1);
    env.fake.members.get(p.id)!.roles = []; // rôle retiré, aucun événement reçu : le cache de la base est inchangé
    const after = await handleAdminSimulate(env.deps, request(url, { cookie: p.session.cookie! }), c.request.id);
    expect(after.status).toBe(403);
    expect(await env.deps.prisma.privacyLog.count({ where: { kind: 'erasure.simulated', requestId: c.request.id } })).toBe(1);
  });
  it('exécution refusée sans confirmation explicite ni validations ; auto-validation refusée', async () => {
    const a = await member(env, 'alice', [ROLE_PRIV]);
    const p = await member(env, 'priv', [ROLE_PRIV]);
    const c = await json<{ request: { id: string } }>(await create(a.session, { type: 'ERASURE' }));
    const id = c.request.id;
    expect((await action(p.session, id, { action: 'execute', scrubMentions: false })).status).toBe(400);
    expect((await action(p.session, id, { action: 'execute', scrubMentions: false, confirm: true })).status).toBeGreaterThanOrEqual(400);
    expect((await action(a.session, id, { action: 'approve' })).status).toBe(403);
    expect((await action(p.session, id, { action: 'approve' })).status).toBe(200);
    expect(await env.deps.prisma.user.count({ where: { discordId: a.id } })).toBe(1);
  });
  it('réglages : activer une purge exige un second administrateur (jamais la même personne)', async () => {
    const p1 = await member(env, 'priv1', [ROLE_PRIV]);
    const p2 = await member(env, 'priv2', [ROLE_PRIV]);
    const put = await handlePutSettings(
      env.deps,
      request('/api/admin/privacy/settings', { method: 'PUT', ...call(p1.session), body: { purgeIpEnabled: true } }),
    );
    expect(put.status, await put.clone().text()).toBe(200);
    const s = () => env.deps.prisma.privacySettings.findUniqueOrThrow({ where: { id: 'privacy' } });
    expect((await s()).purgeIpEnabled).toBe(false); // seulement proposé
    const own = await handleResolveSettings(
      env.deps,
      request('/api/admin/privacy/settings', { method: 'POST', ...call(p1.session), body: { action: 'confirm' } }),
    );
    expect(own.status).toBe(403);
    expect((await s()).purgeIpEnabled).toBe(false);
    // Sans reconnaître la simulation : refusé, avec le nombre exact d'éléments concernés.
    const noAck = await handleResolveSettings(
      env.deps,
      request('/api/admin/privacy/settings', { method: 'POST', ...call(p2.session), body: { action: 'confirm' } }),
    );
    expect(noAck.status).toBe(409);
    const sim = await json<{ previews: Record<string, number> }>(noAck);
    expect(sim.previews).toEqual({ ip: 0 });
    expect((await s()).purgeIpEnabled).toBe(false);
    const ok = await handleResolveSettings(
      env.deps,
      request('/api/admin/privacy/settings', {
        method: 'POST',
        ...call(p2.session),
        body: { action: 'confirm', acknowledged: sim.previews },
      }),
    );
    expect(ok.status).toBe(200);
    expect((await s()).purgeIpEnabled).toBe(true);
  });
});
