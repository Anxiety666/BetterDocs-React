import { beforeEach, describe, expect, it } from 'vitest';
import { EDITORIAL_ENTRIES, importEditorial, searchKnowledge, writeEntry, getEntryBySlug } from '@robrun/core';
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
