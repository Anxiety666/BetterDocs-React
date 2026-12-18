import { describe, expect, it } from 'vitest';
import { LEVEL_BANDS, legacyXpForLevel, MAX_LEVEL, levelBand, levelOf, levelProgress, xpForLevel } from '../src';

describe('courbe de niveaux (phase 13.3, fonctions pures, 100 niveaux)', () => {
  it('valeurs de référence et bornes', () => {
    expect(MAX_LEVEL).toBe(100);
    expect([1, 2, 3, 10, 25, 50, 100].map(xpForLevel)).toEqual([0, 5, 20, 250, 1380, 4810, 16470]);
    expect(() => xpForLevel(0)).toThrow(RangeError);
    expect(() => xpForLevel(MAX_LEVEL + 1)).toThrow(RangeError);
    expect(() => xpForLevel(2.5)).toThrow(RangeError);
  });
  it('strictement croissante, multiples de 5, écarts qui augmentent', () => {
    let prevGap = 0;
    for (let n = 2; n <= MAX_LEVEL; n++) {
      const gap = xpForLevel(n) - xpForLevel(n - 1);
      expect(gap).toBeGreaterThan(0);
      expect(xpForLevel(n) % 5).toBe(0);
      expect(gap).toBeGreaterThanOrEqual(prevGap - 5);
      prevGap = gap;
    }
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
    expect(levelProgress(0)).toEqual({ level: 1, into: 0, needed: 5, ratio: 0 });
    expect(levelProgress(25)).toMatchObject({ level: 3, into: 5, needed: 15, ratio: 5 / 15 });
    expect(levelProgress(10_000_000)).toMatchObject({ level: MAX_LEVEL, needed: 0, ratio: 1 });
  });
  it('la nouvelle courbe est partout moins chère que l’ancienne : aucune expérience acquise ne fait baisser un niveau', () => {
    for (let n = 2; n <= MAX_LEVEL; n++) expect(xpForLevel(n)).toBeLessThan(legacyXpForLevel(n));
    expect(legacyXpForLevel(MAX_LEVEL)).toBe(37285);
    for (let xp = 0; xp <= 40_000; xp += 5) {
      let old = 1;
      while (old < MAX_LEVEL && legacyXpForLevel(old + 1) <= xp) old++;
      expect(levelOf(xp)).toBeGreaterThanOrEqual(old);
    }
  });
  it('paliers d’emblème', () => {
    expect(levelBand(1)).toEqual({ index: 0, name: 'Recrue' });
    expect(levelBand(9).name).toBe('Recrue');
    expect(levelBand(10).name).toBe('Éclaireur');
    expect(levelBand(100).name).toBe(LEVEL_BANDS[LEVEL_BANDS.length - 1]!.name);
  });
});
