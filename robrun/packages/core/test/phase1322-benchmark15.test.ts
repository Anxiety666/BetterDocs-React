import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HELD_OUT_9 } from '../benchmark/held-out-9';
import { HELD_OUT_10 } from '../benchmark/held-out-10';
import { HELD_OUT_11 } from '../benchmark/held-out-11';
import { HELD_OUT_12 } from '../benchmark/held-out-12';
import { HELD_OUT_13 } from '../benchmark/held-out-13';
import { HELD_OUT_14 } from '../benchmark/held-out-14';
import { HELD_OUT_15 } from '../benchmark/held-out-15';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

describe('jeu indépendant n° 15 (phase 13.2.2)', () => {
  it('est bien formé : identifiants uniques, statuts valides, couverture des catégories', () => {
    const ids = HELD_OUT_15.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(HELD_OUT_15.length).toBeGreaterThanOrEqual(50);
    for (const c of HELD_OUT_15) {
      expect(c.turns.length).toBeGreaterThan(0);
      expect(['ANSWER', 'CLARIFY', 'NO_ANSWER', undefined]).toContain(c.status);
      if ((c.status ?? 'ANSWER') === 'ANSWER') expect((c.src ?? []).length).toBeGreaterThan(0);
    }
    expect(new Set(HELD_OUT_15.map((c) => c.category)).size).toBeGreaterThanOrEqual(9);
  });

  it('ne reprend aucune question des jeux n° 9 à 14 (indépendance)', () => {
    const old = new Set(
      [...HELD_OUT_9, ...HELD_OUT_10, ...HELD_OUT_11, ...HELD_OUT_12, ...HELD_OUT_13, ...HELD_OUT_14].flatMap((c) => c.turns.map(norm)),
    );
    const repeated = HELD_OUT_15.flatMap((c) => c.turns).filter((t) => old.has(norm(t)));
    expect(repeated).toEqual([]);
  });

  it('ne contient aucune donnée de membre ni de clan (questions de jeu publiques)', () => {
    const all = HELD_OUT_15.flatMap((c) => c.turns).join(' ');
    expect(all).not.toMatch(/\d{17,20}/); // aucun identifiant Discord
    expect(all).not.toMatch(/@\w+/);
  });

  it('le banc refuse tout appel réel sans autorisation explicite et tout fournisseur payant', () => {
    const src = readFileSync(resolve(__dirname, '../../../scripts/assistant-benchmark-15.ts'), 'utf8');
    expect(src).toContain("BENCH_REAL_CALLS !== 'oui'");
    expect(src).toContain("argv.includes('--reel')");
    expect(src).toContain('preset.paid');
    expect(src).toMatch(/nom contient « test »/);
  });
});
