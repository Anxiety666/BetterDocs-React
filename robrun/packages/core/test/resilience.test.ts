import { describe, expect, it } from 'vitest';
import { createBackoff } from '../src';

describe('reprise progressive des boucles', () => {
  it('délai normal sans échec, doublé à chaque échec, plafonné, remis à zéro au premier succès', () => {
    const b = createBackoff({ random: () => 0.5 });
    expect(b.delay(15_000)).toBe(15_000);
    b.record(true);
    expect(b.delay(15_000)).toBe(30_000);
    b.record(true);
    expect(b.delay(15_000)).toBe(60_000);
    for (let i = 0; i < 20; i++) b.record(true);
    expect(b.delay(15_000)).toBeLessThanOrEqual(10 * 60_000 * 1.1);
    expect(b.delay(15_000)).toBeGreaterThanOrEqual(15_000);
    b.record(false);
    expect(b.failures).toBe(0);
    expect(b.delay(15_000)).toBe(15_000);
  });
  it('jamais plus court que le délai normal, même avec un tirage extrême', () => {
    const b = createBackoff({ random: () => 0 });
    b.record(true);
    expect(b.delay(60_000)).toBeGreaterThanOrEqual(60_000);
  });
});
