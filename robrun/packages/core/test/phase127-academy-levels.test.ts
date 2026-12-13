import { describe, expect, it } from 'vitest';
import { ACADEMY_LEVELS } from '../src/academy/types';
import { TRACKS } from '../src/academy/tracks';

describe('phase 12.7 — niveaux de l’académie', () => {
  it('chaque parcours appartient à l’un des trois niveaux, tous représentés', () => {
    expect(ACADEMY_LEVELS).toHaveLength(3);
    for (const t of TRACKS) expect(ACADEMY_LEVELS).toContain(t.level);
    for (const l of ACADEMY_LEVELS) expect(TRACKS.some((t) => t.level === l)).toBe(true);
  });
  it('la progression va du débutant à l’expert dans l’ordre des parcours', () => {
    const order = TRACKS.map((t) => ACADEMY_LEVELS.indexOf(t.level));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});
