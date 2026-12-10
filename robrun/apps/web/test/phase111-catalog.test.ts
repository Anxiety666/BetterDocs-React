import { describe, expect, it } from 'vitest';
import { COMMANDS } from '@robrun/core';

/** PHASE 11.1 — cohérence de TOUTES les commandes : limites Discord, descriptions en français, pas de ponctuation parasite. */
describe('catalogue des commandes', () => {
  it('noms, descriptions et options respectent les limites de Discord', () => {
    const names = COMMANDS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const c of COMMANDS) {
      expect(c.name).toMatch(/^[a-z0-9_-]{1,32}$/);
      expect(c.description.length).toBeGreaterThan(10);
      expect(c.description.length).toBeLessThanOrEqual(100);
      expect(c.description).not.toMatch(/[.!]$/);
      const opts = c.options ?? [];
      expect(opts.length).toBeLessThanOrEqual(25);
      for (const o of opts) {
        expect(o.name).toMatch(/^[a-z0-9_-]{1,32}$/);
        expect(o.description.length).toBeGreaterThan(5);
        expect(o.description.length).toBeLessThanOrEqual(100);
        expect((o.choices ?? []).length).toBeLessThanOrEqual(25);
        for (const ch of o.choices ?? []) expect(ch.name.length).toBeLessThanOrEqual(100);
        expect(!(o.autocomplete && o.choices)).toBe(true); // Discord refuse les deux ensemble
      }
    }
  });
});
