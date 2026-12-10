import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocalRateLimits } from '@robrun/core';
import { handleWikiAdminGet, handleWikiAdminImport, handleWikiAdminList, handleWikiAdminPut } from '@/server/handlers/wiki-admin';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 12 — administration de l'encyclopédie : droits (rédiger ≠ publier), CSRF, validation, historique. */
const R_EDIT = '730000000000000031';
const R_MANAGE = '730000000000000032';
const R_VIEW = '730000000000000033';
const body = (over: Record<string, unknown> = {}) => ({
  kind: 'GUIDE',
  category: 'guides',
  nameEn: 'Test guide',
  nameFr: 'Guide de test',
  summary: 'Résumé.',
  body: '## Titre\n- un',
  reliability: 'TO_CONFIRM',
  status: 'DRAFT',
  ...over,
});

describe('API admin encyclopédie', () => {
  let env: Env;
  let editor: LoginResult;
  let manager: LoginResult;
  let viewer: LoginResult;
  const put = (slug: string, s: LoginResult | null, b: unknown, extra: { csrf?: string | null; origin?: string | null } = {}) =>
    handleWikiAdminPut(
      env.deps,
      request(`/api/admin/wiki/entries/${slug}`, {
        method: 'PUT',
        body: b,
        ...(s ? { cookie: s.cookie! } : {}),
        csrf: extra.csrf === null ? undefined : (extra.csrf ?? s?.csrf ?? undefined),
        ...(extra.origin !== undefined ? { origin: extra.origin } : {}),
      }),
      slug,
    );

  beforeEach(async () => {
    resetLocalRateLimits();
    const p = testPrisma();
    await p.knowledgeRelation.deleteMany();
    await p.knowledgeChunk.deleteMany();
    await p.knowledgeRevision.deleteMany();
    await p.knowledgeSource.deleteMany();
    await p.knowledgeEntry.deleteMany();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    for (const [id, perms] of [
      [R_EDIT, ['wiki.view', 'wiki.edit']],
      [R_MANAGE, ['wiki.view', 'wiki.edit', 'wiki.manage']],
      [R_VIEW, ['wiki.view']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await p.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await p.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    editor = (await member(env, 'redacteur', [R_EDIT])).session;
    manager = (await member(env, 'admin-wiki', [R_MANAGE])).session;
    viewer = (await member(env, 'lecteur', [R_VIEW])).session;
  });

  it('401 sans session, 403 sans wiki.edit', async () => {
    expect((await handleWikiAdminList(env.deps, request('/api/admin/wiki/entries'))).status).toBe(401);
    expect((await handleWikiAdminList(env.deps, request('/api/admin/wiki/entries', { cookie: viewer.cookie! }))).status).toBe(403);
    expect((await put('guide-test', viewer, body())).status).toBe(403);
  });

  it('refuse l’écriture sans jeton CSRF ou depuis une autre origine', async () => {
    expect((await put('guide-test', editor, body(), { csrf: null })).status).toBe(403);
    expect((await put('guide-test', editor, body(), { origin: 'https://evil.example' })).status).toBe(403);
  });

  it('un rédacteur crée un brouillon mais ne peut ni publier ni modifier une fiche publiée', async () => {
    expect((await put('guide-test', editor, body())).status).toBe(200);
    expect((await put('guide-test', editor, body({ status: 'PUBLISHED' }))).status).toBe(403);
    expect((await put('guide-test', manager, body({ status: 'PUBLISHED' }))).status).toBe(200);
    expect((await put('guide-test', editor, body({ summary: 'Autre.' }))).status).toBe(403);
    const row = await testPrisma().knowledgeEntry.findUnique({ where: { slug: 'guide-test' } });
    expect(row?.status).toBe('PUBLISHED');
    expect(row?.origin).toBe('MANUAL');
  });

  it('valide les données (identifiant, URL de source, champ inconnu, longueur) et ne lit pas un identifiant invalide', async () => {
    expect((await put('Guide_Accentué', editor, body())).status).toBe(422);
    expect((await put('guide-x', editor, body({ extra: 1 }))).status).toBe(400);
    expect((await put('guide-x', editor, body({ summary: 'a'.repeat(601) }))).status).toBe(400);
    expect((await put('guide-x', editor, body({ sources: [{ publisher: 'X', url: 'javascript:alert(1)' }] }))).status).toBe(400);
    expect((await put('guide-x', editor, body({ kind: 'INCONNU' }))).status).toBe(400);
    expect((await handleWikiAdminGet(env.deps, request('/api/admin/wiki/entries/..', { cookie: editor.cookie! }), '..')).status).toBe(404);
  });

  it('conserve l’historique des révisions et le renvoie à l’édition', async () => {
    await put('guide-test', editor, body());
    await put('guide-test', editor, body({ summary: 'Version 2.' }));
    const r = await handleWikiAdminGet(env.deps, request('/api/admin/wiki/entries/guide-test', { cookie: editor.cookie! }), 'guide-test');
    expect(r.status).toBe(200);
    const j = (await r.json()) as { entry: { revisions: { version: number }[]; importHash?: unknown } };
    expect(j.entry.revisions.length).toBe(2);
    expect('importHash' in j.entry).toBe(false);
  });

  it('l’import exige wiki.manage', async () => {
    const asEditor = request('/api/admin/wiki/import', { method: 'POST', body: {}, cookie: editor.cookie!, csrf: editor.csrf! });
    expect((await handleWikiAdminImport(env.deps, asEditor)).status).toBe(403);
  });
});
