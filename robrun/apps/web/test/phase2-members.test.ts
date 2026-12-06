import { beforeEach, describe, expect, it } from 'vitest';
import { handleGetMember, handleListMembers } from '@/server/handlers/members';
import { ROLE_MEMBER, U_MEMBER, seedMembers } from './helpers';
import { R, call, json, member, request, seedKnownMember, setupPhase2, type Env } from './phase2-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase2();
  seedMembers(env);
});

interface ListJson {
  members: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  details: boolean;
  roles: { id: string }[];
}
const list = async (s: Parameters<typeof call>[0], qs = '') =>
  handleListMembers(env.deps, request(`/api/members${qs}`, { cookie: call(s).cookie }));

describe('liste des membres — permissions', () => {
  it('refuse sans session (401) et sans la permission members.view (403), même avec d’autres droits', async () => {
    expect((await handleListMembers(env.deps, request('/api/members'))).status).toBe(401);
    const m = await member(env, 'sansdroit', [R.PROFILE, R.ANN_MANAGE]);
    expect((await list(m.session)).status).toBe(403);
    const lone = await member(env, 'rolemembre', [ROLE_MEMBER]);
    expect((await list(lone.session)).status).toBe(403);
    expect((await handleGetMember(env.deps, request('/api/members/x'), 'x')).status).toBe(401);
  });

  it('members.view : liste SANS aucune donnée détaillée (ID Discord, connexions, bio, permissions)', async () => {
    const viewer = await member(env, 'lecteur', [R.VIEW]);
    await seedKnownMember(env, { id: '830000000000000001', username: 'cible', roleIds: [R.TARGET], robPseudo: 'CibleRob' });
    const res = await list(viewer.session);
    expect(res.status).toBe(200);
    const body = await json<ListJson>(res);
    expect(body.details).toBe(false);
    expect(body.total).toBe(2);
    const text = JSON.stringify(body.members);
    for (const forbidden of ['discordId', 'lastLoginAt', 'firstLoginAt', 'joinedGuildAt', 'bio', 'permissions', 'rolesVerifiedAt']) {
      expect(text).not.toContain(`"${forbidden}"`);
    }
    const cible = body.members.find((m) => m.username === 'cible')!;
    expect(cible).toMatchObject({ robPseudo: 'CibleRob', hasProfile: false, inGuild: true });
    expect(String(cible.avatarUrl)).toMatch(/^https:\/\/cdn\.discordapp\.com\//);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('members.details.view : données détaillées présentes, dont les permissions effectives de la fiche', async () => {
    const lead = await member(env, 'chef', [R.DETAIL]);
    const target = await member(env, 'cible', [R.PROFILE]);
    const body = await json<ListJson>(await list(lead.session));
    expect(body.details).toBe(true);
    const row = body.members.find((m) => m.username === 'cible')!;
    expect(row).toMatchObject({ discordId: target.id, hasProfile: true });
    expect(row.lastLoginAt).toBeTruthy();
    const dbUser = await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: target.id } });
    const one = await json<{ member: { permissions: { key: string }[] } }>(
      await handleGetMember(env.deps, request(`/api/members/${dbUser.id}`, { cookie: lead.session.cookie! }), dbUser.id),
    );
    expect(one.member.permissions.map((p) => p.key).sort()).toEqual(['dashboard.view', 'profile.update', 'profile.view']);
  });

  it('la fiche d’un membre n’expose pas les détails sans members.details.view, et 404 si inconnu', async () => {
    const viewer = await member(env, 'lecteur', [R.VIEW]);
    const target = await member(env, 'cible', [R.PROFILE]);
    const dbUser = await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: target.id } });
    const res = await handleGetMember(env.deps, request(`/api/members/${dbUser.id}`, { cookie: viewer.session.cookie! }), dbUser.id);
    expect(res.status).toBe(200);
    const txt = await res.text();
    expect(txt).not.toContain(target.id);
    expect(txt).not.toContain('permissions');
    const unknown = 'c'.repeat(25);
    expect((await handleGetMember(env.deps, request(`/api/members/${unknown}`, { cookie: viewer.session.cookie! }), unknown)).status).toBe(
      404,
    );
    expect(
      (await handleGetMember(env.deps, request('/api/members/..%2F..', { cookie: viewer.session.cookie! }), '\'; DROP TABLE "User";--'))
        .status,
    ).toBe(400);
  });

  it('un tri qui révélerait des données détaillées est ignoré, et la recherche par ID Discord ne répond pas sans le droit', async () => {
    const viewer = await member(env, 'lecteur', [R.VIEW]);
    await seedKnownMember(env, { id: '830000000000000002', username: 'zeta' });
    await seedKnownMember(env, { id: '830000000000000003', username: 'alpha' });
    const sorted = await json<ListJson>(await list(viewer.session, '?sort=lastLogin&dir=asc'));
    expect(sorted.members.map((m) => m.username)).toEqual(['alpha', 'lecteur', 'zeta']); // tri par défaut (pseudo Discord)
    const byId = await json<ListJson>(await list(viewer.session, '?q=830000000000000002'));
    expect(byId.total).toBe(0);
    const lead = await member(env, 'chef', [R.DETAIL]);
    const byIdOk = await json<ListJson>(await list(lead.session, '?q=830000000000000002'));
    expect(byIdOk.members.map((m) => m.username)).toEqual(['zeta']);
  });
});

describe('liste des membres — recherche, filtres, tri, pagination', () => {
  beforeEach(async () => {
    await seedKnownMember(env, {
      id: '830000000000000010',
      username: 'alice',
      globalName: 'Alice Martin',
      roleIds: [R.TARGET],
      robPseudo: 'Foxtrot',
    });
    await seedKnownMember(env, { id: '830000000000000011', username: 'bob', roleIds: [R.VIEW], joinedGuildAt: new Date('2026-01-01') });
    await seedKnownMember(env, {
      id: '830000000000000012',
      username: 'carol',
      roleIds: [R.TARGET, R.VIEW],
      joinedGuildAt: new Date('2026-03-01'),
    });
    await seedKnownMember(env, { id: '830000000000000013', username: 'dave', inGuild: false });
  });

  it('recherche instantanée insensible à la casse sur pseudo Discord, nom affiché et pseudo ROB RUN', async () => {
    const v = await member(env, 'lecteur', [R.VIEW]);
    const names = async (q: string) =>
      (await json<ListJson>(await list(v.session, `?q=${encodeURIComponent(q)}&status=all`))).members.map((m) => m.username);
    expect(await names('ALI')).toEqual(['alice']);
    expect(await names('martin')).toEqual(['alice']);
    expect(await names('foxtrot')).toEqual(['alice']);
    expect(await names('zzz')).toEqual([]);
    expect(await names('\'; DROP TABLE "User"; --')).toEqual([]);
    expect((await json<ListJson>(await list(v.session, '?status=all'))).total).toBe(5);
  });

  it('filtre par rôle, par statut sur le serveur et par usage du site', async () => {
    const v = await member(env, 'lecteur', [R.VIEW]);
    const q = async (qs: string) => (await json<ListJson>(await list(v.session, qs))).members.map((m) => m.username).sort();
    expect(await q(`?role=${R.TARGET}`)).toEqual(['alice', 'carol']);
    expect(await q(`?role=${R.VIEW}`)).toEqual(['bob', 'carol', 'lecteur']);
    expect(await q('?status=left')).toEqual(['dave']);
    expect(await q('')).toEqual(['alice', 'bob', 'carol', 'lecteur']); // « present » par défaut
    expect(await q('?usage=profile')).toEqual(['lecteur']);
    expect(await q('?usage=never')).toEqual(['alice', 'bob', 'carol']);
  });

  it('pagination cohérente (total, pages, pas de doublon ni d’oubli) et bornes refusées', async () => {
    const v = await member(env, 'lecteur', [R.VIEW]);
    const p1 = await json<ListJson>(await list(v.session, '?status=all&pageSize=2&page=1'));
    const p2 = await json<ListJson>(await list(v.session, '?status=all&pageSize=2&page=2'));
    const p3 = await json<ListJson>(await list(v.session, '?status=all&pageSize=2&page=3'));
    expect([p1.total, p1.pageCount]).toEqual([5, 3]);
    const all = [...p1.members, ...p2.members, ...p3.members].map((m) => m.username);
    expect(all).toEqual(['alice', 'bob', 'carol', 'dave', 'lecteur']);
    expect((await json<ListJson>(await list(v.session, '?pageSize=2&page=99'))).members).toEqual([]);
    for (const bad of [
      '?pageSize=1000',
      '?page=0',
      '?sort=password',
      '?dir=sideways',
      '?status=x',
      '?role=abc',
      '?extra=1',
      `?q=${'a'.repeat(65)}`,
    ]) {
      expect((await list(v.session, bad)).status).toBe(400);
    }
  });

  it('tri par date d’arrivée / dernière connexion pour les détenteurs du droit, valeurs absentes en dernier', async () => {
    const lead = await member(env, 'chef', [R.DETAIL]);
    const names = async (qs: string) => (await json<ListJson>(await list(lead.session, qs))).members.map((m) => m.username);
    expect(await names('?sort=joined&dir=asc&status=all')).toEqual(['bob', 'carol', 'alice', 'chef', 'dave']);
    expect(await names('?sort=joined&dir=desc&status=all&pageSize=2')).toEqual(['carol', 'bob']);
    expect((await names('?sort=lastLogin&dir=desc'))[0]).toBe('chef');
  });

  it('distingue les membres sans profil (jamais connectés) de ceux qui ont un profil, sans date de connexion pour les simples lecteurs', async () => {
    const v = await member(env, 'lecteur', [R.VIEW]);
    const rows = (await json<ListJson>(await list(v.session, '?status=all'))).members;
    expect(rows.filter((m) => m.hasProfile).map((m) => m.username)).toEqual(['lecteur']);
    expect(rows.filter((m) => !m.hasProfile)).toHaveLength(4);
  });
});

describe('liste des membres — changement de rôles pendant la session', () => {
  it('retirer members.details.view retire les détails à la requête suivante (sensible : revérifié en direct)', async () => {
    const lead = await member(env, 'chef', [R.DETAIL]);
    expect((await json<ListJson>(await list(lead.session))).details).toBe(true);
    env.fake.members.get(lead.id)!.roles = [R.VIEW];
    env.advance(11_000);
    const after = await json<ListJson>(await list(lead.session));
    expect(after.details).toBe(false);
    expect(JSON.stringify(after.members)).not.toContain('discordId');
  });

  it('retirer le dernier rôle utile coupe l’accès (403), et un membre parti n’a plus aucun accès (session révoquée)', async () => {
    const lead = await member(env, 'chef', [R.VIEW]);
    env.fake.members.get(lead.id)!.roles = [];
    env.advance(11_000);
    expect((await list(lead.session)).status).toBe(403);
    const gone = await member(env, 'parti', [R.VIEW]);
    env.fake.members.delete(gone.id);
    env.advance(11_000);
    expect((await list(gone.session)).status).toBe(403);
    expect((await list(gone.session)).status).toBe(401);
  });

  it('Discord injoignable : les droits détaillés ne sont pas accordés sur des données périmées (503)', async () => {
    const lead = await member(env, 'chef', [R.DETAIL]);
    env.fake.down = true;
    env.advance(11_000);
    expect((await list(lead.session)).status).toBe(503);
    env.fake.down = false;
  });
});

void U_MEMBER;
