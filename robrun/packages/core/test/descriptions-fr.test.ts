import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mapItem } from '../src/knowledge/import';
import { DESCRIPTIONS_FR, translateDescription } from '../src/knowledge/editorial/descriptions-fr';

/** PHASE 12.2 — traduction française des descriptions d'objets : fiable (jamais inventée), signalée, texte d'origine conservé. */
const sample = JSON.parse(readFileSync(new URL('../../../apps/web/test/fixtures/metaforge-sample.json', import.meta.url), 'utf8')) as {
  items: { items: Parameters<typeof mapItem>[0][] };
};
const NOW = new Date('2026-12-10T12:00:00Z');

describe('descriptions d’objets en français', () => {
  it('traduit un texte connu (espaces normalisés) et renvoie null pour un texte inconnu ou vide', () => {
    expect(translateDescription('A classic assault rifle.')).toBe('Un fusil d’assaut classique.');
    expect(translateDescription('  A classic   assault rifle.  ')).toBe('Un fusil d’assaut classique.');
    expect(translateDescription('A brand new unreleased gadget.')).toBeNull();
    expect(translateDescription('')).toBeNull();
    expect(translateDescription(null)).toBeNull();
  });

  it('chaque traduction est renseignée, distincte de l’original et sans mot anglais courant (anglais restant = noms propres du jeu)', () => {
    const entries = Object.entries(DESCRIPTIONS_FR);
    expect(entries.length).toBeGreaterThanOrEqual(440);
    for (const [en, fr] of entries) {
      expect(fr.trim().length, en).toBeGreaterThan(5);
      expect(fr, en).not.toBe(en);
      expect(fr, en).not.toMatch(/(?<!\p{L})(the|and|with|for|your|you|is|are)(?!\p{L})/u);
    }
  });

  it('la fiche contient la traduction signalée puis le texte d’origine ; sans traduction, l’original seul', () => {
    const raw = sample.items.items[0]!;
    const withFr = mapItem({ ...raw, text: 'A classic assault rifle.' }, undefined, NOW);
    expect(withFr.body).toContain('## Description (traduction française ROB RUN)');
    expect(withFr.body).toContain('Un fusil d’assaut classique.');
    expect(withFr.body).toContain('## Description d’origine (en anglais)\nA classic assault rifle.');
    const without = mapItem({ ...raw, text: 'A brand new unreleased gadget.' }, undefined, NOW);
    expect(without.body).not.toContain('traduction française');
    expect(without.body).toContain('A brand new unreleased gadget.');
  });
});
