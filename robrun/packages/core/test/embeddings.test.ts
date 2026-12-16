import { beforeEach, describe, expect, it } from 'vitest';
import {
  contentHashOf,
  cosine,
  hybridSearch,
  reciprocalRankFusion,
  semanticRank,
  syncEmbeddings,
  writeEntry,
  type EntryInput,
  type TextEncoder,
} from '../src';
import { testPrisma } from '../../../test-support/db';

const NOW = new Date('2026-12-10T12:00:00Z');
const SRC = [{ publisher: 'MetaForge', retrievedAt: NOW }];
/** Encodeur factice déterministe : thèmes sémantiques par mots-clés (aucun modèle, aucun réseau). */
const THEMES = [
  ['vol', 'vole', 'voles', 'recel', 'revendre', 'vendre', 'receleur', 'ecouler', 'illegaux', 'gains'],
  ['arme', 'fusil', 'pistolet'],
  ['vehicule', 'voiture', 'camion'],
];
function fakeEncoder(calls: { n: number } = { n: 0 }): TextEncoder {
  return {
    model: 'fake-test',
    dim: 8,
    encode: (texts) => {
      calls.n += texts.length;
      return Promise.resolve(
        texts.map((t) => {
          const words = t.toLowerCase().split(/[^a-z]+/);
          const v = THEMES.map((th) => words.filter((w) => th.includes(w)).length);
          return [...v, 0.01, 0.01, 0.01, 0.01, 0.01];
        }),
      );
    },
  };
}
function entry(slug: string, nameEn: string, body: string, status: EntryInput['status'] = 'PUBLISHED'): EntryInput {
  return {
    slug,
    kind: 'GUIDE',
    category: 'guide',
    nameEn,
    nameFr: null,
    summary: nameEn,
    body,
    data: {},
    status,
    reliability: 'OFFICIAL',
    verifiedAt: NOW,
    sources: SRC,
  };
}

describe('outils vectoriels purs', () => {
  it('cosinus : identique = 1, orthogonal = 0, dimensions différentes = 0', () => {
    expect(cosine([1, 2], [1, 2])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(cosine([1], [1, 2])).toBe(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });
  it('fusion de rang : un élément bien classé dans les deux listes passe devant, ordre stable', () => {
    const r = reciprocalRankFusion([
      ['a', 'b', 'c'],
      ['c', 'b', 'd'],
    ]);
    expect(r.map((x) => x.id)).toEqual(['c', 'b', 'a', 'd']);
    expect(reciprocalRankFusion([[], []])).toEqual([]);
  });
  it('empreinte stable et sensible au contenu', () => {
    expect(contentHashOf('x')).toBe(contentHashOf('x'));
    expect(contentHashOf('x')).not.toBe(contentHashOf('y'));
  });
});

describe('index sémantique et recherche hybride (base réelle, encodeur factice)', () => {
  const p = testPrisma();
  beforeEach(async () => {
    await p.knowledgeEmbedding.deleteMany();
    await p.knowledgeRelation.deleteMany();
    await p.knowledgeChunk.deleteMany();
    await p.knowledgeRevision.deleteMany();
    await p.knowledgeSource.deleteMany();
    await p.knowledgeEntry.deleteMany();
    await writeEntry(p, entry('recel-test', 'Fence guide', '## Recel\nRevendre le butin volé à un receleur.'), 'IMPORT', undefined, NOW);
    await writeEntry(p, entry('fusil-test', 'Rifle guide', '## Arme\nUn fusil précis.'), 'IMPORT', undefined, NOW);
    await writeEntry(
      p,
      entry('brouillon-test', 'Draft fence', '## Recel\nBrouillon sur le vol et le recel.', 'DRAFT'),
      'IMPORT',
      undefined,
      NOW,
    );
  });

  it('encode seulement les passages publiés, de façon incrémentale, et retire les vecteurs orphelins', async () => {
    const calls = { n: 0 };
    const enc = fakeEncoder(calls);
    const first = await syncEmbeddings(p, enc);
    expect(first.encoded).toBe(first.passages);
    expect(first.passages).toBeGreaterThan(0);
    const total = await p.knowledgeEmbedding.count();
    expect(total).toBe(first.passages);
    const ids = new Set((await p.knowledgeEmbedding.findMany({ select: { entryId: true } })).map((e) => e.entryId));
    const draft = await p.knowledgeEntry.findUniqueOrThrow({ where: { slug: 'brouillon-test' } });
    expect(ids.has(draft.id)).toBe(false);

    const again = await syncEmbeddings(p, enc);
    expect(again.encoded).toBe(0);
    expect(again.unchanged).toBe(first.passages);

    await p.knowledgeEntry.update({ where: { slug: 'fusil-test' }, data: { status: 'ARCHIVED' } });
    const third = await syncEmbeddings(p, enc);
    expect(third.removed).toBeGreaterThan(0);
  });

  it('retrouve une fiche sans mot commun avec la question (là où le lexical échoue) et ne renvoie jamais un brouillon', async () => {
    const enc = fakeEncoder();
    await syncEmbeddings(p, enc);
    const q = 'comment écouler mes gains illégaux ?';
    const lexical = await hybridSearch(p, q, null);
    expect(lexical.map((h) => h.slug)).not.toContain('recel-test');
    const hybrid = await hybridSearch(p, q, enc, { minSimilarity: 0.5 });
    expect(hybrid[0]?.slug).toBe('recel-test');
    expect(hybrid.map((h) => h.slug)).not.toContain('brouillon-test');
    const ranked = await semanticRank(p, enc, q);
    expect(ranked.every((r) => r.similarity <= 1.0001)).toBe(true);
  });

  it('repli sûr : encodeur en panne ou absent = recherche lexicale inchangée', async () => {
    const broken: TextEncoder = { model: 'fake-test', dim: 8, encode: () => Promise.reject(new Error('indisponible')) };
    const a = await hybridSearch(p, 'Fence guide', broken);
    const b = await hybridSearch(p, 'Fence guide', null);
    expect(a.map((h) => h.slug)).toEqual(b.map((h) => h.slug));
    expect(a[0]?.slug).toBe('recel-test');
  });

  it('refuse un vecteur de mauvaise dimension', async () => {
    const bad: TextEncoder = { model: 'bad-test', dim: 8, encode: (t) => Promise.resolve(t.map(() => [1, 2])) };
    await expect(syncEmbeddings(p, bad)).rejects.toThrow(/Dimension inattendue/);
  });
});
