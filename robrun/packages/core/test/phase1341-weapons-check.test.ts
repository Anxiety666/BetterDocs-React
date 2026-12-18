import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyseWeapons, type WeaponCheckRow } from '../src/assets/weapons-check';

const row = (slug: string, name: string, tier: number, icon: string, damage = '10', type = 'SMG'): WeaponCheckRow => ({
  slug,
  name,
  type,
  tier,
  rarity: 2,
  icon,
  stats: [['Damage', damage]],
});

describe('vérification des familles d’armes', () => {
  it('relevé du 2026-12-18 : 17 familles, 46 armes, séries 13 / 3 / 1', () => {
    const rows = JSON.parse(
      readFileSync(path.resolve(__dirname, '../../../docs/ressources/armes-metaforge-2026-12-18.json'), 'utf8'),
    ) as WeaponCheckRow[];
    const r = analyseWeapons(rows);
    expect(r.familyCount).toBe(17);
    expect(r.totalWeapons).toBe(46);
    expect(r.shapes['Mk1-Mk2-Mk3']).toHaveLength(13);
    expect(r.shapes['Mk1-Mk2']).toHaveLength(3);
    expect(r.shapes.Mk2).toEqual(['LM 249']);
  });
  it('signale une variante absente sans l’inventer', () => {
    const r = analyseWeapons([row('a-mk1', 'A Mk1', 1, 'a_m1'), row('a-mk3', 'A Mk3', 3, 'a_m3')]);
    expect(r.families[0]!.mkGaps).toEqual([2]);
    expect(r.families[0]!.variants.map((v) => v.mk)).toEqual([1, 3]);
  });
  it('signale une icône partagée, un rang ≠ Mk et une statistique en baisse', () => {
    const r = analyseWeapons([row('b-mk1', 'B Mk1', 1, 'b_m1', '20'), row('b-mk2', 'B Mk2', 1, 'b_m1', '15')]);
    const kinds = r.issues.map((i) => i.kind);
    expect(kinds).toContain('icône partagée');
    expect(kinds).toContain('rang ≠ Mk');
    expect(kinds).toContain('statistique en baisse avec le Mk');
  });
  it('munition non documentée pour un type inconnu', () => {
    const r = analyseWeapons([row('c-mk1', 'C Mk1', 1, 'c_m1', '1', 'Railgun')]);
    expect(r.families[0]!.ammoSlug).toBeNull();
  });
});
