import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACADEMY_GEAR, MODULES, buildVisualQuiz, strategyTabOf, type GearCard } from '../src';

const cat = (
  JSON.parse(readFileSync(path.resolve(__dirname, '../../../docs/ressources/slugs-metaforge-2026-12-18.json'), 'utf8')) as {
    objets: { slug: string; name: string; category: string }[];
  }
).objets;
const bySlug = new Map(cat.map((o) => [o.slug, o]));
const card = (slug: string): GearCard => ({
  slug,
  name: bySlug.get(slug)!.name,
  category: bySlug.get(slug)!.category,
  itemType: null,
  hasEntry: false,
  strategyTab: strategyTabOf(bySlug.get(slug)!.category),
});

describe('ACADEMY : matériel des modules', () => {
  it('chaque identifiant et chaque module existent (association par identifiant)', () => {
    const modules = new Set(MODULES.map((m) => m.slug));
    for (const [m, slugs] of Object.entries(ACADEMY_GEAR)) {
      expect(modules.has(m), m).toBe(true);
      expect(new Set(slugs).size).toBe(slugs.length);
      for (const s of slugs) expect(bySlug.has(s), `${m}:${s}`).toBe(true);
    }
  });
  it('quiz visuel inactif sans images, actif avec ≥ 4 images validées, leurres de la même catégorie', () => {
    const cards = ACADEMY_GEAR['armes-et-combat']!.map(card);
    const pool = cat.map((o) => card(o.slug));
    expect(buildVisualQuiz(cards, pool, new Set())).toEqual([]);
    expect(buildVisualQuiz(cards, pool, new Set(['rc-5-56-mk1', 'cb45-mk1', 'dp-9-mk1']))).toEqual([]);
    const q = buildVisualQuiz(cards, pool, new Set(cards.map((c) => c.slug)));
    expect(q).toHaveLength(cards.length);
    for (const x of q) {
      expect(x.choices[x.answer]!.slug).toBe(x.imageSlug);
      expect(new Set(x.choices.map((c) => c.slug)).size).toBe(x.choices.length);
      for (const c of x.choices) expect(bySlug.get(c.slug)!.category).toBe(bySlug.get(x.imageSlug)!.category);
    }
    expect(buildVisualQuiz(cards, pool, new Set(cards.map((c) => c.slug)))).toEqual(q);
  });
});
