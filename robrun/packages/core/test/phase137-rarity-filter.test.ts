import { beforeEach, describe, expect, it } from 'vitest';
import { KNOWLEDGE_RARITIES, searchKnowledge, writeEntry } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const p = testPrisma();
const mk = (slug: string, summary: string) => ({
  slug,
  kind: 'ITEM' as const,
  category: 'weapons',
  nameEn: slug,
  summary,
  status: 'PUBLISHED' as const,
});

beforeEach(async () => {
  await resetDb();
  await writeEntry(p, mk('a-commun', 'Fusil · rareté commun · achat 100'), 'IMPORT');
  await writeEntry(p, mk('b-peu-commun', 'Fusil · rareté peu commun · achat 200'), 'IMPORT');
  await writeEntry(p, mk('c-epique', 'Fusil · rareté épique · achat 900'), 'IMPORT');
  await writeEntry(p, mk('d-sans', 'Fusil sans information de rareté'), 'IMPORT');
});

describe('filtre de rareté de l’inventaire', () => {
  it('« commun » ne reprend pas « peu commun », ni les fiches sans rareté', async () => {
    const hits = await searchKnowledge(p, '', { rarity: 'commun' });
    expect(hits.map((h) => h.slug)).toEqual(['a-commun']);
  });
  it('fonctionne aussi avec une recherche textuelle', async () => {
    const hits = await searchKnowledge(p, 'fusil', { rarity: 'épique' });
    expect(hits.map((h) => h.slug)).toEqual(['c-epique']);
  });
  it('une valeur hors liste est ignorée (aucune injection, aucun filtre)', async () => {
    const all = await searchKnowledge(p, '', { rarity: "x%' OR 1=1 --" });
    const none = await searchKnowledge(p, '', {});
    expect(all.map((h) => h.slug)).toEqual(none.map((h) => h.slug));
    expect(KNOWLEDGE_RARITIES).toContain('mythique');
  });
});
