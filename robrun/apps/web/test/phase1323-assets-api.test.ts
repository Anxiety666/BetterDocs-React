import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocalRateLimits, type FetchLike } from '@robrun/core';
import { handleAssetAction, handleAssetsBatch, handleAssetsDashboard, handleAssetsSync } from '@/server/handlers/assets';
import { testPrisma } from '../../../test-support/db';
import { call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

/** Catalogue central des ressources : 401, 403 par palier, CSRF/origine, chemins locaux seulement, validation exigeant une licence décrite. */
const sample = JSON.parse(readFileSync(new URL('./fixtures/metaforge-sample.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const R_VIEW = '730000000000000401';
const R_EDIT = '730000000000000402';
const R_MANAGE = '730000000000000403';
let env: Env;
const db = () => env.deps.prisma;
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
const intelFetch: FetchLike = (url) =>
  url.endsWith('/items') ? Promise.resolve(ok(sample.items)) : Promise.resolve(new Response('no', { status: 404 }));
const DIR = path.resolve(process.cwd(), 'public', 'game-assets', 'test');
const FILE = '/game-assets/test/essai-technique.webp';

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setupPhase2();
  env.deps.intelFetch = intelFetch;
  await testPrisma().$executeRawUnsafe('TRUNCATE "GameAsset","IntelCache","RateLimitBucket" CASCADE');
  for (const [id, perms] of [
    [R_VIEW, ['wiki.view']],
    [R_EDIT, ['wiki.view', 'wiki.edit']],
    [R_MANAGE, ['wiki.view', 'wiki.edit', 'wiki.manage']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  mkdirSync(DIR, { recursive: true });
  writeFileSync(path.join(DIR, 'essai-technique.webp'), Buffer.from('fichier-technique-de-test'));
});

const R = (p: string, s: LoginResult | null, method = 'GET', body?: unknown, extra: Parameters<typeof request>[1] = {}) =>
  request(p, {
    method,
    ...(s ? (method === 'GET' ? { cookie: s.cookie! } : call(s)) : {}),
    ...(body !== undefined ? { body } : {}),
    ...extra,
  });

describe('catalogue central des ressources (API)', () => {
  it('lecture : 401 sans session, 403 sans wiki.edit ; la synchronisation exige wiki.manage, CSRF et origine', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const editor = await member(env, 'editor', [R_EDIT]);
    const manager = await member(env, 'manager', [R_MANAGE]);
    expect((await handleAssetsDashboard(env.deps, R('/api/admin/ressources', null))).status).toBe(401);
    expect((await handleAssetsDashboard(env.deps, R('/api/admin/ressources', viewer.session))).status).toBe(403);
    expect((await handleAssetsDashboard(env.deps, R('/api/admin/ressources', editor.session))).status).toBe(200);
    expect((await handleAssetsSync(env.deps, R('/api/admin/ressources', editor.session, 'POST', {}))).status).toBe(403);
    expect((await handleAssetsSync(env.deps, R('/api/admin/ressources', manager.session, 'POST', {}, { csrf: 'faux' }))).status).toBe(403);
    expect(
      (await handleAssetsSync(env.deps, R('/api/admin/ressources', manager.session, 'POST', {}, { origin: 'https://evil.example' })))
        .status,
    ).toBe(403);
    const r = await handleAssetsSync(env.deps, R('/api/admin/ressources', manager.session, 'POST', {}));
    expect(r.status).toBe(200);
    const d = await json<{ stats: { total: number; illustrated: number }; canManage: boolean }>(
      await handleAssetsDashboard(env.deps, R('/api/admin/ressources', manager.session)),
    );
    expect(d.stats.total).toBeGreaterThan(0);
    expect(d.stats.illustrated).toBe(0);
    expect(d.canManage).toBe(true);
  });

  it('proposer puis valider : chemin local obligatoire, fichier existant, licence décrite ; rejet retire l’affichage', async () => {
    const manager = await member(env, 'manager', [R_MANAGE]);
    const editor = await member(env, 'editor', [R_EDIT]);
    await handleAssetsSync(env.deps, R('/api/admin/ressources', manager.session, 'POST', {}));
    const slug = (await db().gameAsset.findFirstOrThrow({ orderBy: { slug: 'asc' } })).slug;
    const act = (body: unknown, s: LoginResult | null = manager.session, sl = slug) =>
      handleAssetAction(env.deps, R(`/api/admin/ressources/${sl}`, s, 'POST', body), sl);

    expect((await act({ action: 'propose', imagePath: FILE }, editor.session)).status).toBe(403);
    expect((await act({ action: 'propose', imagePath: FILE }, null)).status).toBe(401);
    expect((await act({ action: 'propose', imagePath: 'https://static.example/x.webp' })).status).toBe(422);
    expect((await act({ action: 'propose', imagePath: '/game-assets/../../package.json' })).status).toBe(422);
    expect((await act({ action: 'propose', imagePath: '/game-assets/test/inexistant.webp' })).status).toBe(422);
    expect((await act({ action: 'propose', imagePath: FILE, extra: 1 })).status).toBe(400);
    expect((await act({ action: 'propose', imagePath: FILE }, manager.session, 'inconnu')).status).toBe(404);

    expect((await act({ action: 'validate', license: 'ok' })).status).toBe(400);
    expect((await act({ action: 'validate', license: 'Autorisation écrite de l’éditeur (test)' })).status).toBe(400);
    expect((await act({ action: 'propose', imagePath: FILE })).status).toBe(200);
    expect((await db().gameAsset.findUniqueOrThrow({ where: { slug } })).imageStatus).toBe('PROPOSED');
    expect((await act({ action: 'validate', license: 'Autorisation écrite de l’éditeur (test)' })).status).toBe(200);
    const a = await db().gameAsset.findUniqueOrThrow({ where: { slug } });
    expect(a).toMatchObject({ imageStatus: 'VALIDATED', licenseStatus: 'VERIFIED', imagePath: FILE });
    expect(a.imageSha256).toMatch(/^[a-f0-9]{64}$/);
    expect((await act({ action: 'reject', reason: 'droits retirés' })).status).toBe(200);
    expect((await db().gameAsset.findUniqueOrThrow({ where: { slug } })).imageStatus).toBe('REJECTED');
    rmSync(DIR, { recursive: true, force: true });
  });

  it('lot : 403 sans wiki.manage, CSRF exigé, validation groupée avec licence décrite, seuls les objets à valider changent', async () => {
    const editor = await member(env, 'editor', [R_EDIT]);
    const manager = await member(env, 'manager', [R_MANAGE]);
    expect((await handleAssetsSync(env.deps, R('/api/admin/ressources', manager.session, 'POST', {}))).status).toBe(200);
    const slugs = (await db().gameAsset.findMany({ take: 3, orderBy: { slug: 'asc' } })).map((a) => a.slug);
    await db().gameAsset.update({
      where: { slug: slugs[0]! },
      data: { imageStatus: 'PROPOSED', imagePath: '/game-assets/items/a.webp', imageSha256: 'a'.repeat(64) },
    });
    const body = { action: 'validate', slugs, license: 'Autorisation écrite de l’éditeur (essai technique)' };
    expect((await handleAssetsBatch(env.deps, R('/api/admin/ressources/lot', null, 'POST', body))).status).toBe(401);
    expect((await handleAssetsBatch(env.deps, R('/api/admin/ressources/lot', editor.session, 'POST', body))).status).toBe(403);
    expect(
      (await handleAssetsBatch(env.deps, R('/api/admin/ressources/lot', manager.session, 'POST', body, { csrf: 'faux' }))).status,
    ).toBe(403);
    expect(
      (await handleAssetsBatch(env.deps, R('/api/admin/ressources/lot', manager.session, 'POST', { ...body, license: 'x' }))).status,
    ).toBe(400);
    expect((await handleAssetsBatch(env.deps, R('/api/admin/ressources/lot', manager.session, 'POST', { ...body, extra: 1 }))).status).toBe(
      400,
    );
    const r = await handleAssetsBatch(env.deps, R('/api/admin/ressources/lot', manager.session, 'POST', body));
    expect(r.status).toBe(200);
    const out = (await json(r)) as { done: string[]; failed: unknown[] };
    expect(out.done).toEqual([slugs[0]]);
    expect(out.failed).toHaveLength(2);
    expect((await db().gameAsset.findUnique({ where: { slug: slugs[0]! } }))?.imageStatus).toBe('VALIDATED');
  });
});
