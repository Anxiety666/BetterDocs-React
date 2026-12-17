import { describe, expect, it } from 'vitest';
import { isContentless } from '../src/assistant/engine';
import { topZScore, withSemanticAssist } from '../src/assistant/semantic-assist';
import type { Answer } from '../src/assistant/types';

describe('assistance sémantique (phase 13.2)', () => {
  it('reconnaît les entrées sans sujet, seulement sans contexte', () => {
    expect(isContentless('Aide-moi', {})).toBe(true);
    expect(isContentless('Et celui-là ?', {})).toBe(true);
    expect(isContentless('Et celui-là ?', { slugs: ['arme-x'] })).toBe(false);
    expect(isContentless('Quelle arme pour 10000 ?', {})).toBe(false);
  });
  it('score z : nul si trop peu de résultats, élevé si le premier se détache', () => {
    expect(topZScore([0.9, 0.5])).toBe(0);
    expect(topZScore([0.95, 0.8, 0.8, 0.79, 0.79, 0.78, 0.78])).toBeGreaterThan(2);
  });
  it('sans encodeur, la réponse est rendue telle quelle (repli lexical)', async () => {
    const a = { status: 'NO_ANSWER', title: 'Pas de réponse fiable' } as unknown as Answer;
    const out = await withSemanticAssist({ prisma: {} as never, semantic: null }, 'q', {}, a, () => Promise.reject(new Error('non')));
    expect(out).toBe(a);
  });
  it('ne touche jamais un refus de garde ni une erreur d’encodeur', async () => {
    const guard = { status: 'NO_ANSWER', title: 'Hors périmètre' } as unknown as Answer;
    const enc = { model: 'm', dim: 8, encode: () => Promise.reject(new Error('boom')) };
    expect(await withSemanticAssist({ prisma: {} as never, semantic: enc }, 'q', {}, guard, () => Promise.reject(new Error('x')))).toBe(
      guard,
    );
    const noAns = { status: 'NO_ANSWER', title: 'Pas de réponse fiable' } as unknown as Answer;
    expect(await withSemanticAssist({ prisma: {} as never, semantic: enc }, 'q', {}, noAns, () => Promise.reject(new Error('x')))).toBe(
      noAns,
    );
  });
  it('ne « sauve » jamais une lacune connue', async () => {
    const gap = { status: 'NO_ANSWER', title: 'Pas de réponse fiable', knownGap: true } as unknown as Answer;
    const enc = { model: 'm', dim: 8, encode: () => Promise.reject(new Error('ne doit pas être appelé')) };
    expect(await withSemanticAssist({ prisma: {} as never, semantic: enc }, 'q', {}, gap, () => Promise.reject(new Error('x')))).toBe(gap);
  });
});
