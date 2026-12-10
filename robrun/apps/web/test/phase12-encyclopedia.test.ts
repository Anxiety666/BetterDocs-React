import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  PERMISSION_DEFINITIONS,
  fold,
  getEntryBySlug,
  importMetaForge,
  knowledgeFacets,
  queryTerms,
  resetLocalRateLimits,
  searchKnowledge,
  searchPassages,
  writeEntry,
  type FetchLike,
} from '@robrun/core';
import { handleWikiSuggest } from '@/server/handlers/wiki';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 12 — encyclopédie : import MetaForge (réponses simulées, calquées sur la vraie API), recherche, corrections manuelles préservées. */
const sample = JSON.parse(readFileSync(new URL('./fixtures/metaforge-sample.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const NOW = new Date('2026-12-10T12:00:00Z');
const deps = () => ({ prisma: testPrisma(), now: () => NOW });
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
const mock = (): { f: FetchLike; urls: string[] } => {
  const urls: string[] = [];
  const f: FetchLike = (url) => {
    urls.push(url);
    if (url.endsWith('/items')) return Promise.resolve(json(sample.items));
    if (url.endsWith('/weapons')) return Promise.resolve(json(sample.weapons));
    if (url.endsWith('/heists')) return Promise.resolve(json(sample.heists));
    return Promise.resolve(new Response('no', { status: 404 }));
  };
  return { f, urls };
};

beforeEach(async () => {
  resetLocalRateLimits();
  const p = testPrisma();
  await p.$executeRawUnsafe(
    'TRUNCATE "KnowledgeRevision","KnowledgeChunk","KnowledgeRelation","KnowledgeSource","KnowledgeEntry","KnowledgeImportRun","IntelCache","RateLimitBucket" CASCADE',
  );
});

describe('permissions de l’encyclopédie', () => {
  it('trois permissions : lecture ordinaire ; rédaction et administration sensibles (convention : tout ce qui écrit)', () => {
    const wiki = PERMISSION_DEFINITIONS.filter((p) => p.key.startsWith('wiki.'));
    const by = Object.fromEntries(wiki.map((p) => [p.key, p.sensitive]));
    expect(by).toEqual({ 'wiki.view': false, 'wiki.edit': true, 'wiki.manage': true });
  });
});

describe('normalisation et synonymes', () => {
  it('sans accents ni ponctuation ; synonymes français/anglais ; mots vides ignorés', () => {
    expect(fold('  Clé de Sûreté — Hôtel! ')).toBe('cle de surete hotel');
    const t = queryTerms('comment trouver une clé');
    expect(t.words).toEqual(['trouver', 'cle']);
    expect(t.expanded).toEqual(expect.arrayContaining(['key', 'keys', 'clef']));
    expect(queryTerms('x'.repeat(500)).name.length).toBeLessThanOrEqual(80);
  });
});

describe('import MetaForge', () => {
  it('importe objets, clés, armes et braquages publiés ; une seconde exécution ne change rien et n’appelle pas le réseau (cache)', async () => {
    const m = mock();
    const r1 = await importMetaForge(deps(), m.f);
    expect(r1.status).toBe('OK');
    expect(r1.created).toBeGreaterThan(20);
    expect(Object.keys(r1.byKind)).toEqual(expect.arrayContaining(['WEAPON', 'KEY', 'HEIST']));
    const calls = m.urls.length;
    const r2 = await importMetaForge(deps(), m.f);
    expect(r2.created).toBe(0);
    expect(r2.updated).toBe(0);
    expect(r2.unchanged).toBe(r1.created);
    expect(m.urls.length).toBe(calls);
    const heist = await getEntryBySlug(testPrisma(), 'braquage-strip-club');
    expect(heist?.kind).toBe('HEIST');
    expect(heist?.reliability).toBe('TO_CONFIRM');
    expect(heist?.sources[0]).toMatchObject({ publisher: 'MetaForge' });
    expect(heist?.relationsFrom.length).toBeGreaterThan(0);
    const runs = await testPrisma().knowledgeImportRun.findMany();
    expect(runs.map((r) => r.status)).toEqual(['OK', 'OK']);
  });

  it('source indisponible : échec journalisé, aucune fiche créée', async () => {
    const f: FetchLike = () => Promise.resolve(new Response('x', { status: 503 }));
    const r = await importMetaForge(deps(), f);
    expect(r.status).toBe('FAILED');
    expect(await testPrisma().knowledgeEntry.count()).toBe(0);
  });

  it('une correction manuelle est préservée par un import ultérieur et verrouille le champ', async () => {
    await importMetaForge(deps(), mock().f);
    const p = testPrisma();
    const e = await p.knowledgeEntry.findFirstOrThrow({ where: { kind: 'KEY' } });
    await writeEntry(
      p,
      {
        slug: e.slug,
        kind: 'KEY',
        category: e.category,
        nameEn: e.nameEn,
        nameFr: 'Clé corrigée',
        summary: e.summary,
        data: e.data as object,
      },
      'MANUAL',
      { discordId: '123456789012345678', name: 'Admin' },
      NOW,
    );
    const after = await p.knowledgeEntry.findUniqueOrThrow({ where: { id: e.id } });
    expect(after.nameFr).toBe('Clé corrigée');
    expect(after.lockedFields).toContain('nameFr');
    await p.intelCache.deleteMany();
    const r = await importMetaForge(deps(), mock().f);
    expect(r.updated).toBe(0);
    const still = await p.knowledgeEntry.findUniqueOrThrow({ where: { id: e.id } });
    expect(still.nameFr).toBe('Clé corrigée');
    const revs = await p.knowledgeRevision.findMany({ where: { entryId: e.id }, orderBy: { version: 'asc' } });
    expect(revs.map((x) => x.origin)).toEqual(['IMPORT', 'MANUAL']);
    const audit = await p.auditLog.findFirst({ where: { action: 'wiki.entry_updated', targetId: e.id } });
    expect(audit?.actorDiscordId).toBe('123456789012345678');
    expect(JSON.stringify(audit?.details)).not.toContain('Clé corrigée');
  });
});

describe('recherche', () => {
  beforeEach(async () => {
    const r = await importMetaForge(deps(), mock().f);
    expect(r.status, r.errorCode).toBe('OK');
  });

  it('nom exact, préfixe, faute de frappe', async () => {
    const p = testPrisma();
    const k = await p.knowledgeEntry.findFirstOrThrow({ where: { kind: 'WEAPON' }, orderBy: { nameEn: 'asc' } });
    expect((await searchKnowledge(p, k.nameEn))[0]?.slug).toBe(k.slug);
    expect((await searchKnowledge(p, k.nameEn.slice(0, 4).toUpperCase())).map((h) => h.slug)).toContain(k.slug);
    const typo = k.nameEn.replace(/[aeiou]/i, '').toLowerCase();
    expect((await searchKnowledge(p, typo)).map((h) => h.slug)).toContain(k.slug);
  });

  it('synonymes français : « clé » trouve des clés ; filtres de type', async () => {
    const p = testPrisma();
    const hits = await searchKnowledge(p, 'clé', { kinds: ['KEY'] });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.kind === 'KEY')).toBe(true);
    const heists = await searchKnowledge(p, 'braquage', { kinds: ['HEIST'] });
    expect(heists.length).toBeGreaterThan(0);
    expect((await searchKnowledge(p, '', { kinds: ['HEIST'] })).length).toBe(3);
  });

  it('brouillons jamais renvoyés ; requêtes hostiles sans effet', async () => {
    const p = testPrisma();
    const e = await p.knowledgeEntry.findFirstOrThrow({ where: { kind: 'WEAPON' } });
    await p.knowledgeEntry.update({ where: { id: e.id }, data: { status: 'DRAFT' } });
    expect((await searchKnowledge(p, e.nameEn)).map((h) => h.slug)).not.toContain(e.slug);
    expect(await getEntryBySlug(p, e.slug)).toBeNull();
    expect((await getEntryBySlug(p, e.slug, { includeUnpublished: true }))?.slug).toBe(e.slug);
    for (const q of ['\'; DROP TABLE "KnowledgeEntry"; --', '%_\\', ':* | & !', '<script>alert(1)</script>', 'a'.repeat(5000)]) {
      await expect(searchKnowledge(p, q)).resolves.toBeInstanceOf(Array);
    }
    expect(await p.knowledgeEntry.count()).toBeGreaterThan(20);
    expect(await getEntryBySlug(p, '../etc/passwd')).toBeNull();
  });

  it('passages citables : chaque passage renvoie sa fiche, sa fiabilité et un titre', async () => {
    const hits = await searchPassages(testPrisma(), 'strip club clé');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]).toMatchObject({ reliability: 'TO_CONFIRM' });
    expect(hits.every((h) => h.slug && h.heading && h.text)).toBe(true);
    const facets = await knowledgeFacets(testPrisma());
    expect(facets.some((f) => f.kind === 'HEIST')).toBe(true);
  });
});

// ================================================================================================ API du site
describe('API de suggestion : droits et validation', () => {
  const R_WIKI = '730000000000000021';
  const R_NONE = '730000000000000022';
  let env: Env;
  let reader: LoginResult;
  let plain: LoginResult;
  const get = (path: string, s?: LoginResult) => request(path, s ? { cookie: s.cookie! } : {});

  beforeEach(async () => {
    resetLocalRateLimits();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    for (const [id, perms] of [
      [R_WIKI, ['wiki.view']],
      [R_NONE, ['dashboard.view']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await testPrisma().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await testPrisma().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    reader = (await member(env, 'lecteur', [R_WIKI])).session;
    plain = (await member(env, 'simple', [R_NONE])).session;
    await importMetaForge({ prisma: testPrisma(), now: () => NOW }, mock().f);
  });

  it('401 sans session, 403 sans wiki.view, 200 avec', async () => {
    expect((await handleWikiSuggest(env.deps, get('/api/wiki/suggest?q=cle'))).status).toBe(401);
    expect((await handleWikiSuggest(env.deps, get('/api/wiki/suggest?q=cle', plain))).status).toBe(403);
    const ok = await handleWikiSuggest(env.deps, get('/api/wiki/suggest?q=key', reader));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { suggestions: { slug: string; kind: string }[] };
    expect(body.suggestions.length).toBeGreaterThan(0);
    expect(body.suggestions.length).toBeLessThanOrEqual(8);
  });

  it('requête trop courte : liste vide ; paramètre inconnu ou trop long : 400 ; brouillons absents', async () => {
    const short = await handleWikiSuggest(env.deps, get('/api/wiki/suggest?q=a', reader));
    expect(await short.json()).toEqual({ suggestions: [] });
    expect((await handleWikiSuggest(env.deps, get('/api/wiki/suggest?q=abc&x=1', reader))).status).toBe(400);
    expect((await handleWikiSuggest(env.deps, get(`/api/wiki/suggest?q=${'a'.repeat(200)}`, reader))).status).toBe(400);
    await testPrisma().knowledgeEntry.updateMany({ data: { status: 'DRAFT' } });
    const none = await handleWikiSuggest(env.deps, get('/api/wiki/suggest?q=key', reader));
    expect(((await none.json()) as { suggestions: unknown[] }).suggestions).toEqual([]);
  });
});
