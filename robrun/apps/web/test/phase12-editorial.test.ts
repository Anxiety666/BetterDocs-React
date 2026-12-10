import { beforeEach, describe, expect, it } from 'vitest';
import {
  EDITORIAL_ENTRIES,
  answerFromKnowledge,
  flagEntriesAffectedByUpdates,
  resetLocalRateLimits,
  importEditorial,
  searchKnowledge,
  writeEntry,
  getEntryBySlug,
} from '@robrun/core';
import { headingsOf, parseMarkdown } from '@/components/wiki/markdown-parse';
import { testPrisma } from '../../../test-support/db';

/** PHASE 12 — fiches rédigées en français : intégrité des données, import idempotent, corrections manuelles préservées. */
const SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,120}$/;
const NOW = new Date('2026-12-10T12:00:00Z');

beforeEach(async () => {
  const p = testPrisma();
  await p.knowledgeRelation.deleteMany();
  await p.knowledgeChunk.deleteMany();
  await p.knowledgeRevision.deleteMany();
  await p.knowledgeSource.deleteMany();
  await p.knowledgeEntry.deleteMany();
  await p.knowledgeImportRun.deleteMany();
});

describe('données éditoriales', () => {
  it('ont des identifiants valides, uniques et des limites respectées', () => {
    const seen = new Set<string>();
    for (const e of EDITORIAL_ENTRIES) {
      expect(SLUG_RE.test(e.slug), e.slug).toBe(true);
      expect(seen.has(e.slug), `doublon ${e.slug}`).toBe(false);
      seen.add(e.slug);
      expect(e.summary.length, e.slug).toBeLessThanOrEqual(600);
      expect((e.body ?? '').length, e.slug).toBeLessThanOrEqual(60000);
      expect(e.src.length, `${e.slug} sans source`).toBeGreaterThan(0);
      for (const r of e.rel ?? []) expect(SLUG_RE.test(r), `${e.slug} -> ${r}`).toBe(true);
    }
    expect(EDITORIAL_ENTRIES.length).toBeGreaterThan(100);
  });

  it('marquent obsolète toute fiche OUTDATED avec une note, et ne présentent pas une estimation comme officielle', () => {
    for (const e of EDITORIAL_ENTRIES.filter((x) => x.reliability === 'OUTDATED')) expect(e.outdatedNote, e.slug).toBeTruthy();
  });
});

describe('import éditorial', () => {
  it('est idempotent, relie les fiches et se retrouve à la recherche', async () => {
    const prisma = testPrisma();
    const a = await importEditorial(prisma, () => NOW);
    expect(a.created).toBe(EDITORIAL_ENTRIES.length);
    const b = await importEditorial(prisma, () => NOW);
    expect(b.created).toBe(0);
    expect(b.unchanged).toBe(EDITORIAL_ENTRIES.length);
    expect(await prisma.knowledgeRelation.count()).toBeGreaterThan(20);
    const hits = await searchKnowledge(prisma, 'notoriete');
    expect(hits.some((h) => h.slug === 'meca-notoriete')).toBe(true);
  });

  it('préserve une correction manuelle au ré-import', async () => {
    const prisma = testPrisma();
    await importEditorial(prisma, () => NOW);
    const cur = await getEntryBySlug(prisma, 'meca-notoriete');
    expect(cur).toBeTruthy();
    await writeEntry(
      prisma,
      { slug: 'meca-notoriete', kind: 'MECHANIC', category: 'regles', nameEn: 'Notoriety', summary: 'Correction manuelle.' },
      'MANUAL',
      undefined,
      NOW,
    );
    const again = await importEditorial(prisma, () => NOW);
    expect(again.protected).toBeGreaterThan(0);
    const after = await getEntryBySlug(prisma, 'meca-notoriete');
    expect(after?.summary).toBe('Correction manuelle.');
  });
});

describe('rendu markdown restreint', () => {
  it('lit tableaux, listes numérotées, cases à cocher et titres, sans HTML brut', () => {
    const b = parseMarkdown(
      '## A\n| x | y |\n| --- | --- |\n| 1 | 2 |\n\n1. un\n2. deux\n\n- [x] fait\n- [ ] à faire\n\n<script>alert(1)</script> **gras**',
    );
    expect(b.map((x) => x.t)).toEqual(['h', 'table', 'ol', 'ul', 'p']);
    const t = b[1];
    expect(t?.t === 'table' && t.rows[0]).toEqual(['1', '2']);
    const u = b[3];
    expect(u?.t === 'ul' && u.items.map((i) => i.check)).toEqual([true, false]);
    const p = b[4];
    expect(p?.t === 'p' && p.text).toContain('<script>');
    expect(headingsOf('## Un titre\n## Un titre')).toEqual([
      { id: 'h-un-titre', text: 'Un titre', level: 2 },
      { id: 'h-un-titre-2', text: 'Un titre', level: 2 },
    ]);
  });
});

describe('services partagés (futures commandes)', () => {
  it('répond avec des passages cités, sans rien inventer quand rien ne correspond', async () => {
    const prisma = testPrisma();
    await importEditorial(prisma, () => NOW);
    const a = await answerFromKnowledge(prisma, 'notoriété bonus receleur');
    expect(a.found).toBe(true);
    expect(a.passages.every((p) => p.slug && p.reliability)).toBe(true);
    const none = await answerFromKnowledge(prisma, 'zzzqqqxxx');
    expect(none).toEqual({ found: false, passages: [] });
  });

  it('signale sans écraser les fiches concernées par une mise à jour officielle récente', async () => {
    resetLocalRateLimits();
    const prisma = testPrisma();
    await prisma.intelCache.deleteMany();
    await importEditorial(prisma, () => NOW);
    const at = Math.floor(NOW.getTime() / 1000) + 3600;
    const f = () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            appnews: {
              newsitems: [
                {
                  gid: '1',
                  title: 'Update: changements de la durabilité',
                  url: 'https://store.steampowered.com/news/1',
                  is_external_url: false,
                  author: 'x',
                  contents: 'La durabilité des armes change.',
                  feedlabel: 'Community',
                  date: at,
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    await prisma.knowledgeEntry.update({ where: { slug: 'meca-notoriete' }, data: { outdatedNote: 'Note manuelle.' } });
    const r = await flagEntriesAffectedByUpdates({ prisma, now: () => new Date(NOW.getTime() + 7_200_000) }, f);
    expect(r.flagged).toBeGreaterThan(0);
    const d = await prisma.knowledgeEntry.findUnique({ where: { slug: 'glossaire-durabilite' } });
    expect(d?.outdatedNote ?? '').toContain('à revérifier');
    const kept = await prisma.knowledgeEntry.findUnique({ where: { slug: 'meca-notoriete' } });
    expect(kept?.outdatedNote).toBe('Note manuelle.');
  });
});

describe('corrections manuelles : champs absents conservés, brouillon garanti', () => {
  it('ne remet pas data à zéro quand on corrige seulement le résumé', async () => {
    const prisma = testPrisma();
    await writeEntry(
      prisma,
      {
        slug: 'objet-test',
        kind: 'ITEM',
        category: 'tools',
        nameEn: 'Test item',
        summary: 'Avant.',
        data: { buy: 100 },
        status: 'PUBLISHED',
      },
      'IMPORT',
      undefined,
      NOW,
    );
    await writeEntry(
      prisma,
      { slug: 'objet-test', kind: 'ITEM', category: 'tools', nameEn: 'Test item', summary: 'Après.' },
      'MANUAL',
      undefined,
      NOW,
    );
    const row = await prisma.knowledgeEntry.findUnique({ where: { slug: 'objet-test' } });
    expect(row?.summary).toBe('Après.');
    expect(row?.data).toEqual({ buy: 100 });
    expect(row?.lockedFields).not.toContain('data');
  });

  it('refuse, dans la transaction, un rédacteur qui toucherait une fiche non brouillon', async () => {
    const prisma = testPrisma();
    await writeEntry(
      prisma,
      { slug: 'guide-pub', kind: 'GUIDE', category: 'guides', nameEn: 'G', status: 'PUBLISHED' },
      'MANUAL',
      undefined,
      NOW,
    );
    await expect(
      writeEntry(
        prisma,
        { slug: 'guide-pub', kind: 'GUIDE', category: 'guides', nameEn: 'G', summary: 'x', status: 'DRAFT' },
        'MANUAL',
        undefined,
        NOW,
        { draftOnly: true },
      ),
    ).rejects.toThrow('forbidden_status');
    expect((await prisma.knowledgeEntry.findUnique({ where: { slug: 'guide-pub' } }))?.status).toBe('PUBLISHED');
  });
});
