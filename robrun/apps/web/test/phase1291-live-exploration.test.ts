import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { entryExploration, importMetaForge, recentPublishedUpdates, resetLocalRateLimits, type FetchLike } from '@robrun/core';
import { handleLiveUpdates } from '@/server/handlers/live';
import { testPrisma } from '../../../test-support/db';
import { json, member, request, setupPhase2, type Env } from './phase2-helpers';

/** PHASE 12.9.1 — ZOBIUM LIVE (historique des publications) et pistes d'exploration d'une fiche : droits, filtrage, aucune fuite. */
const sample = JSON.parse(readFileSync(new URL('./fixtures/metaforge-sample.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const R_BOTH = '730000000000000401';
const R_INTEL = '730000000000000402';
const R_WIKI = '730000000000000403';
let env: Env;
const db = () => env.deps.prisma;
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
const fetcher: FetchLike = (url) => {
  for (const k of ['items', 'weapons', 'heists']) if (url.endsWith(`/${k}`)) return Promise.resolve(ok(sample[k]));
  return Promise.resolve(new Response('no', { status: 404 }));
};

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setupPhase2();
  await testPrisma().$executeRawUnsafe(
    'TRUNCATE "AcademyProgress","AcademyFavorite","AcademyContribution","AcademyModule","KnowledgeChange","KnowledgeRevision","KnowledgeChunk","KnowledgeRelation","KnowledgeSource","KnowledgeEntry","KnowledgeImportRun","IntelCache","RateLimitBucket" CASCADE',
  );
  for (const [id, perms] of [
    [R_BOTH, ['intel.view', 'wiki.view']],
    [R_INTEL, ['intel.view']],
    [R_WIKI, ['wiki.view']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
});

async function seedChanges() {
  await importMetaForge({ prisma: db(), now: () => new Date() }, fetcher);
  const entries = await db().knowledgeEntry.findMany({ where: { status: 'PUBLISHED' }, take: 3, orderBy: { slug: 'asc' } });
  expect(entries.length).toBeGreaterThanOrEqual(2);
  const base = { runId: 'run-test', entryKind: 'ITEM', fields: ['price'], detectedAt: new Date('2026-12-01T10:00:00Z') };
  // validé et publié -> visible ; en attente -> invisible ; validé mais fiche non publiée -> invisible
  await db().knowledgeChange.create({
    data: { ...base, slug: entries[0]!.slug, change: 'UPDATED', state: 'VALIDATED', reviewedAt: new Date('2026-12-02T10:00:00Z') },
  });
  await db().knowledgeChange.create({ data: { ...base, slug: entries[1]!.slug, change: 'NEW', state: 'PENDING' } });
  await db().knowledgeEntry.update({ where: { slug: entries[2]!.slug }, data: { status: 'DRAFT' } });
  await db().knowledgeChange.create({
    data: { ...base, slug: entries[2]!.slug, change: 'NEW', state: 'VALIDATED', reviewedAt: new Date('2026-12-03T10:00:00Z') },
  });
  return entries;
}

describe('GET /api/live/updates', () => {
  it('401 sans session ; 403 sans intel.view OU sans wiki.view ; 200 avec les deux', async () => {
    const both = await member(env, 'both', [R_BOTH]);
    const intelOnly = await member(env, 'intel', [R_INTEL]);
    const wikiOnly = await member(env, 'wiki', [R_WIKI]);
    expect((await handleLiveUpdates(env.deps, request('/api/live/updates'))).status).toBe(401);
    expect((await handleLiveUpdates(env.deps, request('/api/live/updates', { cookie: intelOnly.session.cookie! }))).status).toBe(403);
    expect((await handleLiveUpdates(env.deps, request('/api/live/updates', { cookie: wikiOnly.session.cookie! }))).status).toBe(403);
    const res = await handleLiveUpdates(env.deps, request('/api/live/updates', { cookie: both.session.cookie! }));
    expect(res.status).toBe(200);
  });

  it('ne renvoie que des changements VALIDÉS sur des fiches PUBLIÉES, sans donnée de membre', async () => {
    const entries = await seedChanges();
    const both = await member(env, 'both', [R_BOTH]);
    const res = await handleLiveUpdates(env.deps, request('/api/live/updates', { cookie: both.session.cookie! }));
    const body = await json<{ items: { slug: string; kindLabel: string; at: string }[] }>(res);
    expect(body.items.map((i) => i.slug)).toEqual([entries[0]!.slug]);
    expect(body.items[0]!.kindLabel).toBeTruthy();
    const text = JSON.stringify(body);
    expect(text).not.toContain('discordId');
    expect(text).not.toContain('reviewedById');
    expect(text).not.toContain('"before"');
  });
});

describe('entryExploration', () => {
  it('propose des alternatives publiées du même type/catégorie et les modules publiés qui citent la fiche', async () => {
    await importMetaForge({ prisma: db(), now: () => new Date() }, fetcher);
    const weapons = await db().knowledgeEntry.findMany({ where: { kind: 'WEAPON', status: 'PUBLISHED' }, orderBy: { slug: 'asc' } });
    expect(weapons.length).toBeGreaterThanOrEqual(2);
    const [a, b] = weapons as [(typeof weapons)[number], (typeof weapons)[number]];
    const base = {
      trackId: 'recrue',
      position: 1,
      summary: 'Résumé.',
      body: 'Corps du module assez long pour être valide.',
      readingSlugs: [a.slug],
    };
    await db().academyModule.create({ data: { ...base, slug: 'mod-publie', title: 'Module publié', status: 'PUBLISHED' } });
    await db().academyModule.create({ data: { ...base, slug: 'mod-brouillon', title: 'Module brouillon', status: 'DRAFT' } });
    const out = await entryExploration(db(), a);
    expect(out.modules.map((m) => m.slug)).toEqual(['mod-publie']);
    expect(out.alternatives.every((x) => x.slug !== a.slug)).toBe(true);
    if (a.category === b.category) expect(out.alternatives.map((x) => x.slug)).toContain(b.slug);
    await db().knowledgeEntry.update({ where: { slug: b.slug }, data: { status: 'DRAFT' } });
    expect((await entryExploration(db(), a)).alternatives.map((x) => x.slug)).not.toContain(b.slug);
  });
});

describe('recentPublishedUpdates', () => {
  it('est vide sans changement validé', async () => {
    expect(await recentPublishedUpdates(db(), 5)).toEqual([]);
  });
});
