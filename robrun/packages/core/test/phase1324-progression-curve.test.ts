import { describe, expect, it } from 'vitest';
import { MAX_LEVEL, levelOf, levelProgress, xpForLevel } from '../src';

describe('courbe de niveaux (préparation 13.3, fonctions pures)', () => {
  it('cumul 50·n·(n−1) et bornes', () => {
    expect([1, 2, 3, 10].map(xpForLevel)).toEqual([0, 100, 300, 4500]);
    expect(() => xpForLevel(0)).toThrow(RangeError);
    expect(() => xpForLevel(MAX_LEVEL + 1)).toThrow(RangeError);
    expect(() => xpForLevel(2.5)).toThrow(RangeError);
  });
  it('levelOf est l’inverse exact de xpForLevel, à l’unité près, sur tous les niveaux', () => {
    for (let n = 1; n <= MAX_LEVEL; n++) {
      expect(levelOf(xpForLevel(n))).toBe(n);
      if (n > 1) expect(levelOf(xpForLevel(n) - 1)).toBe(n - 1);
    }
  });
  it('valeurs aberrantes et plafond', () => {
    expect([levelOf(-5), levelOf(Number.NaN), levelOf(Infinity), levelOf(0)]).toEqual([1, 1, 1, 1]);
    expect(levelOf(10_000_000)).toBe(MAX_LEVEL);
  });
  it('progression dans le niveau', () => {
    expect(levelProgress(0)).toEqual({ level: 1, into: 0, needed: 100, ratio: 0 });
    expect(levelProgress(150)).toMatchObject({ level: 2, into: 50, needed: 200, ratio: 0.25 });
    expect(levelProgress(10_000_000)).toMatchObject({ level: MAX_LEVEL, needed: 0, ratio: 1 });
  });
});
