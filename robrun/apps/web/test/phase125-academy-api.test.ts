import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocalRateLimits, type FetchLike } from '@robrun/core';
import {
  handleAcademyComplete,
  handleAcademyContribute,
  handleAcademyFavorite,
  handleAcademyModule,
  handleAcademyOverview,
  handleAcademyReset,
  handleAdminAcademy,
  handleAdminReviewContribution,
  handleAdminSaveModule,
  handleLiveDashboard,
  handleLiveRefresh,
  handleLiveReview,
} from '@/server/handlers/academy';
import { testPrisma } from '../../../test-support/db';
import { call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

/** API de ZOBIUM ACADEMY et ZOBIUM LIVE : 401, 403, CSRF/origine, schéma strict, droits par palier (voir / rédiger / administrer). */
const sample = JSON.parse(readFileSync(new URL('./fixtures/metaforge-sample.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const R_VIEW = '730000000000000301';
const R_EDIT = '730000000000000302';
const R_MANAGE = '730000000000000303';
const R_OTHER = '730000000000000304';
let env: Env;
const db = () => env.deps.prisma;
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
const intelFetch: FetchLike = (url) => {
  for (const k of ['items', 'weapons', 'heists']) if (url.endsWith(`/${k}`)) return Promise.resolve(ok(sample[k]));
  return Promise.resolve(new Response('no', { status: 404 }));
};

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setupPhase2();
  env.deps.intelFetch = intelFetch;
  await testPrisma().$executeRawUnsafe(
    'TRUNCATE "AcademyProgress","AcademyFavorite","AcademyContribution","AcademyModule","KnowledgeChange","KnowledgeRevision","KnowledgeChunk","KnowledgeRelation","KnowledgeSource","KnowledgeEntry","KnowledgeImportRun","IntelCache","RateLimitBucket" CASCADE',
  );
  for (const [id, perms] of [
    [R_OTHER, ['dashboard.view']],
    [R_VIEW, ['wiki.view']],
    [R_EDIT, ['wiki.view', 'wiki.edit']],
    [R_MANAGE, ['wiki.view', 'wiki.edit', 'wiki.manage']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
});

const R = (path: string, s: LoginResult | null, method = 'GET', body?: unknown, extra: Parameters<typeof request>[1] = {}) =>
  request(path, {
    method,
    ...(s ? (method === 'GET' ? { cookie: s.cookie! } : call(s)) : {}),
    ...(body !== undefined ? { body } : {}),
    ...extra,
  });
const moduleBody = (over: object = {}) => ({
  slug: 'mon-module',
  trackId: 'recrue',
  position: 90,
  title: 'Mon module',
  summary: 'Un résumé assez clair pour la liste.',
  objectives: ['Comprendre'],
  body: 'Un corps de texte suffisamment long pour être valide.',
  tips: ['Une astuce'],
  checklist: ['Une étape'],
  quiz: [{ q: 'Question ?', choices: ['A', 'B'], answer: 1, explain: 'Parce que B.' }],
  readingSlugs: [],
  minutes: 5,
  status: 'DRAFT',
  ...over,
});

describe('lecture et quiz (wiki.view)', () => {
  it('401 sans session, 403 sans wiki.view ; parcours installés au premier usage ; aucune bonne réponse envoyée', async () => {
    const nobody = await member(env, 'nobody', [R_OTHER]);
    const viewer = await member(env, 'viewer', [R_VIEW]);
    expect((await handleAcademyOverview(env.deps, R('/api/academy', null))).status).toBe(401);
    expect((await handleAcademyOverview(env.deps, R('/api/academy', nobody.session))).status).toBe(403);
    const o = await json<{ tracks: { id: string; modules: { slug: string }[] }[]; results: unknown[] }>(
      await handleAcademyOverview(env.deps, R('/api/academy', viewer.session)),
    );
    expect(o.tracks.map((t) => t.id)).toEqual(['recrue', 'combattant', 'veteran', 'expert', 'commandement']);
    const slug = o.tracks[0]!.modules[0]!.slug;
    const res = await handleAcademyModule(env.deps, R(`/api/academy/modules/${slug}`, viewer.session), slug);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('"answer"');
    expect(text).not.toContain('"explain"');
    expect((await handleAcademyModule(env.deps, R('/api/academy/modules/inconnu', viewer.session), 'inconnu')).status).toBe(404);
    expect((await handleAcademyModule(env.deps, R('/api/academy/modules/..%2Fx', viewer.session), '../x')).status).toBe(404);
  });

  it('quiz : CSRF, origine, schéma strict ; progression enregistrée seulement avec save ; favori ; effacement', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    await handleAcademyOverview(env.deps, R('/api/academy', viewer.session));
    const mod = await db().academyModule.findFirstOrThrow({ where: { status: 'PUBLISHED' } });
    const path = `/api/academy/modules/${mod.slug}`;
    const post = (body: unknown, extra: Parameters<typeof request>[1] = {}, s: LoginResult | null = viewer.session) =>
      handleAcademyComplete(env.deps, R(path, s, 'POST', body, extra), mod.slug);
    const good = (mod.quiz as { answer: number }[]).map((q) => q.answer);
    expect((await post({ answers: good, save: false }, {}, null)).status).toBe(401);
    expect((await post({ answers: good, save: false }, { csrf: 'faux' })).status).toBe(403);
    expect((await post({ answers: good, save: false }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post({ answers: good, save: false, extra: 1 })).status).toBe(400);
    expect((await post({ answers: [99], save: false })).status).toBe(400);
    const r = await post({ answers: good, save: false });
    expect(r.status).toBe(200);
    expect((await json<{ result: { score: number } }>(r)).result.score).toBe(good.length);
    expect(await db().academyProgress.count()).toBe(0);
    await post({ answers: good, save: true });
    expect(await db().academyProgress.count()).toBe(1);
    const fav = (body: unknown) => handleAcademyFavorite(env.deps, R('/api/academy/favorites', viewer.session, 'POST', body));
    expect((await fav({ kind: 'MODULE', ref: mod.slug, on: true })).status).toBe(200);
    expect((await fav({ kind: 'MODULE', ref: 'inconnu', on: true })).status).toBe(404);
    expect((await fav({ kind: 'AUTRE', ref: mod.slug, on: true })).status).toBe(400);
    const del = await handleAcademyReset(env.deps, R('/api/academy/progress', viewer.session, 'DELETE'));
    expect((await json<{ deleted: number }>(del)).deleted).toBe(1);
  });

  it('propositions : validation, pas de lien, plafond de 5 en attente', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const send = (body: unknown) => handleAcademyContribute(env.deps, R('/api/academy/contributions', viewer.session, 'POST', body));
    expect((await send({ kind: 'TIP', text: 'court' })).status).toBe(422);
    expect((await send({ kind: 'TIP', text: 'Voyez https://exemple.test pour la suite' })).status).toBe(422);
    expect((await send({ kind: 'PIRATE', text: 'Une proposition assez longue' })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await send({ kind: 'TIP', text: `Une astuce numéro ${i} assez longue` })).status).toBe(201);
    expect((await send({ kind: 'TIP', text: 'Une sixième astuce assez longue' })).status).toBe(429);
  });
});

describe('administration (wiki.edit / wiki.manage)', () => {
  it('403 pour un simple lecteur ; un rédacteur crée des brouillons mais ne publie pas ; un responsable publie', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const editor = await member(env, 'editor', [R_EDIT]);
    const manager = await member(env, 'manager', [R_MANAGE]);
    expect((await handleAdminAcademy(env.deps, R('/api/admin/academy', viewer.session))).status).toBe(403);
    const put = (s: LoginResult, module: object, expectedVersion: number | null = null) =>
      handleAdminSaveModule(env.deps, R('/api/admin/academy', s, 'PUT', { expectedVersion, module }));
    expect((await put(viewer.session, moduleBody())).status).toBe(403);
    expect((await put(editor.session, moduleBody())).status).toBe(200);
    expect((await put(editor.session, moduleBody({ status: 'PUBLISHED' }), 1)).status).toBe(403);
    expect((await put(editor.session, moduleBody(), null)).status).toBe(409); // identifiant déjà pris
    expect((await put(manager.session, moduleBody({ summary: 'voir https://x.test' }), 1)).status).toBe(422);
    expect((await put(manager.session, moduleBody({ status: 'PUBLISHED' }), 7)).status).toBe(409); // version périmée
    expect((await put(manager.session, moduleBody({ status: 'PUBLISHED' }), 1)).status).toBe(200);
    // Visible des membres seulement une fois publié.
    const viewerView = await handleAcademyModule(env.deps, R('/api/academy/modules/mon-module', viewer.session), 'mon-module');
    expect(viewerView.status).toBe(200);
    const list = await json<{ modules: unknown[]; canManage: boolean }>(
      await handleAdminAcademy(env.deps, R('/api/admin/academy', editor.session)),
    );
    expect(list.canManage).toBe(false);
  });

  it('relecture des propositions : wiki.edit, une seule décision, rien n’est publié', async () => {
    const viewer = await member(env, 'viewer', [R_VIEW]);
    const editor = await member(env, 'editor', [R_EDIT]);
    await handleAcademyOverview(env.deps, R('/api/academy', viewer.session));
    await handleAcademyContribute(
      env.deps,
      R('/api/academy/contributions', viewer.session, 'POST', { kind: 'TIP', text: 'Une astuce proposée par un membre.' }),
    );
    const c = await db().academyContribution.findFirstOrThrow();
    const rev = (s: LoginResult, id: string, decision: string) =>
      handleAdminReviewContribution(env.deps, R(`/api/admin/academy/contributions/${id}`, s, 'POST', { decision }), id);
    expect((await rev(viewer.session, c.id, 'ACCEPTED')).status).toBe(403);
    expect((await rev(editor.session, c.id, 'MAYBE')).status).toBe(400);
    expect((await rev(editor.session, c.id, 'ACCEPTED')).status).toBe(200);
    expect((await rev(editor.session, c.id, 'REJECTED')).status).toBe(409);
    expect(await db().academyModule.count({ where: { origin: 'STAFF' } })).toBe(0);
  });

  it('veille : lecture wiki.edit, lancement et validation wiki.manage, rien de publié automatiquement, intervalle minimal', async () => {
    const editor = await member(env, 'editor', [R_EDIT]);
    const manager = await member(env, 'manager', [R_MANAGE]);
    expect((await handleLiveDashboard(env.deps, R('/api/admin/veille', editor.session))).status).toBe(200);
    expect((await handleLiveRefresh(env.deps, R('/api/admin/veille', editor.session, 'POST'))).status).toBe(403);
    expect((await handleLiveRefresh(env.deps, R('/api/admin/veille', manager.session, 'POST', undefined, { csrf: 'faux' }))).status).toBe(
      403,
    );
    const run = await handleLiveRefresh(env.deps, R('/api/admin/veille', manager.session, 'POST'));
    expect(run.status).toBe(200);
    expect(await db().knowledgeEntry.count({ where: { status: 'PUBLISHED' } })).toBe(0);
    expect((await handleLiveRefresh(env.deps, R('/api/admin/veille', manager.session, 'POST'))).status).toBe(429);
    const ch = await db().knowledgeChange.findFirstOrThrow({ where: { change: 'NEW' } });
    const rev = (s: LoginResult, decision: string) =>
      handleLiveReview(env.deps, R(`/api/admin/veille/changes/${ch.id}`, s, 'POST', { decision }), ch.id);
    expect((await rev(editor.session, 'VALIDATED')).status).toBe(403);
    expect((await rev(manager.session, 'PEUT-ETRE')).status).toBe(400);
    expect((await rev(manager.session, 'VALIDATED')).status).toBe(200);
    expect((await rev(manager.session, 'VALIDATED')).status).toBe(409);
    expect((await db().knowledgeEntry.findUniqueOrThrow({ where: { slug: ch.slug } })).status).toBe('PUBLISHED');
  });
});
