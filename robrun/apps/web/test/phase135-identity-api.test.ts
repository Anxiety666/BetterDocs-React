import { beforeEach, describe, expect, it } from 'vitest';
import { identity as idy, progression as pg, resetLocalRateLimits } from '@robrun/core';
import {
  handleAdminIdentity,
  handleAdminIdentityCosmetic,
  handleIdentityGet,
  handleIdentityPrefsGet,
  handleIdentityPrefsSave,
  handleIdentityReset,
  handleIdentitySave,
} from '@/server/handlers/identity';
import { testPrisma } from '../../../test-support/db';
import { call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

/** API de l'identité (13.5) : 401, 403, CSRF/origine, schéma strict, équiper un élément verrouillé impossible, 409 périmé, administration. */
const R_OTHER = '735000000000000401';
const R_VIEW = '735000000000000402';
const R_ADMIN_READ = '735000000000000405';
const R_ADMIN_WRITE = '735000000000000406';
let env: Env;
const db = () => env.deps.prisma;
const actor = { discordId: '1', name: 'test' };

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setupPhase2();
  await testPrisma().$executeRawUnsafe(
    'TRUNCATE "XpEvent","TrophyAward","ProgressionProfile","ProgressionSettings","IdentityProfile","IdentityCosmeticOverride","RateLimitBucket" CASCADE',
  );
  for (const [id, perms] of [
    [R_OTHER, ['dashboard.view']],
    [R_VIEW, ['profile.view']],
    [R_ADMIN_READ, ['profile.view', 'settings.view']],
    [R_ADMIN_WRITE, ['profile.view', 'settings.view', 'settings.manage']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 40);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 40 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  await pg.saveSettings(db(), { enabled: true, rankingsEnabled: true }, actor);
});

const R = (path: string, s: LoginResult | null, method = 'GET', body?: unknown, extra: Parameters<typeof request>[1] = {}) =>
  request(path, {
    method,
    ...(s ? (method === 'GET' ? { cookie: s.cookie! } : call(s)) : {}),
    ...(body !== undefined ? { body } : {}),
    ...extra,
  });

describe('lecture de sa collection', () => {
  it('401 sans session, 403 sans profile.view, 200 avec', async () => {
    const nobody = await member(env, 'nobody', [R_OTHER]);
    const viewer = await member(env, 'viewer', [R_VIEW]);
    expect((await handleIdentityGet(env.deps, R('/api/identity', null))).status).toBe(401);
    expect((await handleIdentityGet(env.deps, R('/api/identity', nobody.session))).status).toBe(403);
    const res = await handleIdentityGet(env.deps, R('/api/identity', viewer.session));
    expect(res.status).toBe(200);
    expect((await json<{ enabled: boolean }>(res)).enabled).toBe(true);
  });
});

describe('enregistrement : CSRF, origine, schéma strict, éléments verrouillés, version', () => {
  it('refuse sans jeton, hors origine, avec un champ inconnu ou une clé mal formée', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const put = (body: unknown, extra: Parameters<typeof request>[1] = {}, s: LoginResult | null = viewer.session) =>
      handleIdentitySave(env.deps, R('/api/identity', s, 'PUT', body, extra));
    expect((await put({ expectedVersion: 0 }, {}, null)).status).toBe(401);
    expect((await put({ expectedVersion: 0 }, { csrf: 'faux' })).status).toBe(403);
    expect((await put({ expectedVersion: 0 }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await put({ expectedVersion: 0, userId: 'x' })).status).toBe(400);
    expect((await put({ expectedVersion: 0, frame: 'pas une clé' })).status).toBe(400);
    expect((await put({ expectedVersion: 0, bio: 'x'.repeat(401) })).status).toBe(400);
  });

  it('équiper un cadre verrouillé est refusé (403) et rien n’est écrit ; un élément par défaut est accepté', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const put = (body: unknown) => handleIdentitySave(env.deps, R('/api/identity', viewer.session, 'PUT', body));
    const locked = await put({ expectedVersion: 0, frame: 'frame:couronne' });
    expect([403, 422]).toContain(locked.status);
    expect(await db().identityProfile.count()).toBe(0);
    const ok = await put({ expectedVersion: 0, frame: 'frame:recrue', bio: 'Toujours là le soir.' });
    expect(ok.status).toBe(200);
    // version périmée = 409, rien n'est écrasé
    const stale = await put({ expectedVersion: 0, bio: 'Autre appareil' });
    expect(stale.status).toBe(409);
    const row = await db().identityProfile.findFirst();
    expect(row?.bio).toBe('Toujours là le soir.');
  });

  it('un membre ne peut agir que sur sa propre identité : aucun champ userId n’est accepté et la ligne écrite est la sienne', async () => {
    const a = await member(env, 'a', [R_VIEW]);
    const b = await member(env, 'b', [R_VIEW]);
    expect((await handleIdentitySave(env.deps, R('/api/identity', a.session, 'PUT', { expectedVersion: 0, bio: 'Salut' }))).status).toBe(
      200,
    );
    const ua = await db().user.findUniqueOrThrow({ where: { discordId: a.id } });
    const ub = await db().user.findUniqueOrThrow({ where: { discordId: b.id } });
    const rows = await db().identityProfile.findMany();
    expect(rows.map((r) => r.userId)).toEqual([ua.id]);
    expect(rows.some((r) => r.userId === ub.id)).toBe(false);
  });

  it('réinitialisation : exige le jeton CSRF puis revient à l’apparence par défaut', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    await handleIdentitySave(env.deps, R('/api/identity', viewer.session, 'PUT', { expectedVersion: 0, bio: 'Avant' }));
    expect(
      (await handleIdentityReset(env.deps, R('/api/identity/reset', viewer.session, 'POST', { expectedVersion: 1 }, { csrf: 'faux' })))
        .status,
    ).toBe(403);
    expect((await handleIdentityReset(env.deps, R('/api/identity/reset', viewer.session, 'POST', { expectedVersion: 1 }))).status).toBe(
      200,
    );
    const row = await db().identityProfile.findFirst();
    expect(row).toMatchObject({ version: 2, frameKey: null, bannerKey: null, accentKey: null });
  });
});

describe('préférences personnelles', () => {
  it('enregistre, relit, refuse un schéma invalide ; sans effet sur les permissions', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const put = (body: unknown, extra: Parameters<typeof request>[1] = {}) =>
      handleIdentityPrefsSave(env.deps, R('/api/identity/prefs', viewer.session, 'PUT', body, extra));
    expect((await put({ density: 'compact' }, { csrf: 'faux' })).status).toBe(403);
    expect((await put({ density: 'gigantesque' })).status).toBe(400);
    expect((await put({ density: 'compact', reduceMotion: true })).status).toBe(200);
    const got = await json<{ prefs: { density: string; reduceMotion: boolean } }>(
      await handleIdentityPrefsGet(env.deps, R('/api/identity/prefs', viewer.session)),
    );
    expect(got.prefs).toMatchObject({ density: 'compact', reduceMotion: true });
  });
});

describe('administration des cosmétiques', () => {
  it('lecture = settings.view ; retrait = settings.manage + CSRF ; un élément par défaut est non retirable ; audit écrit', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const reader = await member(env, 'reader', [R_ADMIN_READ]);
    const writer = await member(env, 'writer', [R_ADMIN_WRITE]);
    expect((await handleAdminIdentity(env.deps, R('/api/admin/identity', null))).status).toBe(401);
    expect((await handleAdminIdentity(env.deps, R('/api/admin/identity', viewer.session))).status).toBe(403);
    expect((await handleAdminIdentity(env.deps, R('/api/admin/identity', reader.session))).status).toBe(200);
    const off = (s: LoginResult | null, id: string, extra: Parameters<typeof request>[1] = {}) =>
      handleAdminIdentityCosmetic(env.deps, R(`/api/admin/identity/cosmetics/${id}`, s, 'PUT', { disabled: true }, extra), id);
    expect((await off(reader.session, 'frame:acier')).status).toBe(403);
    expect((await off(writer.session, 'frame:acier', { csrf: 'faux' })).status).toBe(403);
    expect((await off(writer.session, 'frame:recrue')).status).toBe(409);
    expect((await off(writer.session, 'frame:acier')).status).toBe(200);
    expect(await db().identityCosmeticOverride.count({ where: { key: 'frame:acier', disabled: true } })).toBe(1);
    expect(await db().auditLog.count({ where: { action: 'identity.cosmetic_disabled' } })).toBe(1);
    expect(idy.DEFAULT_APPEARANCE).toBeTruthy();
  });

  it('13.5.1 : sans contributions.view aucun titre financier ; sans settings.manage aucune récompense secrète', async () => {
    const reader = await member(env, 'reader2', [R_ADMIN_READ]);
    const writer = await member(env, 'writer2', [R_ADMIN_WRITE]);
    const read = async (s: LoginResult) =>
      json<{ catalogue: { id: string; secret: boolean }[]; hiddenSecrets: number }>(
        await handleAdminIdentity(env.deps, R('/api/admin/identity', s)),
      );
    const a = await read(reader.session);
    expect(JSON.stringify(a)).not.toContain('bienfaiteur');
    expect(a.catalogue.some((c) => c.secret)).toBe(false);
    expect(a.hiddenSecrets).toBeGreaterThan(0);
    const b = await read(writer.session);
    expect(JSON.stringify(b)).not.toContain('bienfaiteur'); // settings.manage n'ouvre pas la finance
    expect(b.catalogue.some((c) => c.secret)).toBe(true);
    expect(b.hiddenSecrets).toBe(0);
  });

  it('13.7 : une récompense secrète verrouillée n\u2019expose aucun identifiant technique révélateur', async () => {
    const viewer = await member(env, 'viewer7', [R_VIEW]);
    const res = await handleIdentityGet(env.deps, R('/api/identity', viewer.session));
    expect(res.status).toBe(200);
    const body = (await res.json()) as unknown;
    const locked: { id: string; label: string }[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') {
        const o = v as Record<string, unknown>;
        if (o.label === 'Récompense secrète' && typeof o.id === 'string') locked.push(o as { id: string; label: string });
        Object.values(o).forEach(walk);
      }
    };
    walk(body);
    expect(locked.length).toBeGreaterThan(0);
    for (const it of locked) expect(it.id).toMatch(/^secret:[0-9a-f]{12}$/);
  });
});
