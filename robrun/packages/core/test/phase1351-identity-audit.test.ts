import { describe, expect, it } from 'vitest';
import { COSMETIC_KINDS, KIND_USE, OWN_COSMETICS, auditCosmetics, auditTitles, reachability } from '../src/identity/all';

/** Audit du catalogue cosmétique (13.5.1) : aucune récompense impossible, redondante ou secrète sans trophée secret. */
describe('audit du catalogue cosmétique', () => {
  it('aucune erreur dans les cosmétiques ni dans les titres', () => {
    const errors = [...auditCosmetics(), ...auditTitles()].filter((f) => f.severity === 'erreur');
    expect(errors).toEqual([]);
  });

  it('la rareté ne baisse jamais quand la difficulté monte (avis = échec ici)', () => {
    expect(auditCosmetics().filter((f) => f.message.includes('rareté inférieure'))).toEqual([]);
  });

  it('détecte une récompense impossible, un doublon et un secret mal relié', () => {
    const base = OWN_COSMETICS.find((d) => d.kind === 'special' && !d.secret)!;
    const bad = [
      { ...base, id: 'special:a', condition: { kind: 'level', level: 400 } as const },
      { ...base, id: 'special:b', condition: { kind: 'trophy', key: 'inexistant', tier: 1 } as const },
      { ...base, id: 'special:c' },
      { ...base, id: 'special:d' },
      { ...base, id: 'special:e', secret: true },
    ];
    const msgs = auditCosmetics(bad).map((f) => `${f.id}:${f.message}`);
    expect(msgs.some((m) => m.startsWith('special:a:') && m.includes('hors de la courbe'))).toBe(true);
    expect(msgs.some((m) => m.startsWith('special:b:') && m.includes('inexistant'))).toBe(true);
    expect(msgs.some((m) => m.startsWith('special:d:') && m.includes('redondant'))).toBe(true);
    expect(msgs.some((m) => m.startsWith('special:e:') && m.includes('secrète'))).toBe(true);
    expect(reachability({ kind: 'always' })).toBeNull();
  });

  it('chaque catégorie a un texte d’utilité concret et chaque élément une description', () => {
    for (const k of COSMETIC_KINDS) expect(KIND_USE[k].length).toBeGreaterThan(20);
    for (const d of OWN_COSMETICS) expect(d.description.length).toBeGreaterThan(5);
  });
});
