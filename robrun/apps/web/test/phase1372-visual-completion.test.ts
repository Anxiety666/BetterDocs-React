import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { glyphArtId, INDIVIDUAL_ART_IDS } from '../src/lib/glyph-kind';
import individual from '../src/lib/glyph-individual.json';
import manifest from '../src/lib/game-icons.manifest.json';

/** 13.7.2 — collection complète : chaque objet qui partageait un visuel a désormais sa propre illustration ORIGINALE. */
const available = new Set((manifest as { available: string[] }).available);
const map = individual as Record<string, string>;

describe('illustrations individuelles (13.7.2)', () => {
  it('295 objets ont une illustration propre, toutes distinctes', () => {
    expect(Object.keys(map)).toHaveLength(295);
    expect(new Set(Object.values(map)).size).toBe(295);
    expect(INDIVIDUAL_ART_IDS).toHaveLength(295);
  });

  it('chaque identifiant respecte le format, figure au manifeste et a ses fichiers 32/64/128/256 (jamais confondu avec une arme)', () => {
    for (const id of Object.values(map)) {
      expect(id).toMatch(/^objet-i-[a-z0-9-]{1,50}$/);
      expect(available.has(id), id).toBe(true);
      for (const s of [32, 64, 128, 256]) {
        expect(existsSync(join(__dirname, '../public/icons', `${id}-${s}.webp`)), `${id}-${s}`).toBe(true);
      }
    }
  });

  it('glyphArtId renvoie l’illustration individuelle (insensible à la casse) avant la classe générique', () => {
    const [slug, id] = Object.entries(map)[0]!;
    expect(glyphArtId('tool', slug)).toBe(id);
    expect(glyphArtId('cargo', slug.toUpperCase())).toBe(id);
    expect(glyphArtId('tool', 'objet-inexistant-xyz')).not.toMatch(/^objet-i-/);
  });
});
