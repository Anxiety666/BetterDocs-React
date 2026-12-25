import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ARMORY_ART, ARMORY_FAMILIES, SLUG_ART_131, glyphArtId } from '../src/lib/glyph-kind';
import manifest from '../src/lib/game-icons.manifest.json';

/** 13.7.1 — armurerie : 46 armes, 46 illustrations originales distinctes, présentes sur le disque et au manifeste. */
describe('armurerie illustrée (13.7.1)', () => {
  const available = new Set((manifest as { available: string[] }).available);

  it('46 armes, 17 familles, une illustration distincte par arme', () => {
    expect(ARMORY_ART).toHaveLength(46);
    expect(Object.keys(ARMORY_FAMILIES)).toHaveLength(17);
    expect(new Set(ARMORY_ART).size).toBe(46);
  });

  it('chaque illustration est au manifeste et existe en toutes tailles sur le disque', () => {
    for (const id of ARMORY_ART) {
      expect(available.has(id), id).toBe(true);
      for (const size of [32, 64, 128, 256])
        expect(existsSync(resolve(__dirname, `../public/icons/${id}-${size}.webp`)), `${id}-${size}`).toBe(true);
    }
  });

  it('l’identifiant de la fiche suffit à retrouver l’illustration, quelle que soit la classe ou la casse', () => {
    expect(glyphArtId('rifle', 'rc-5-56-mk2')).toBe('arme-rc-5-56-mk2');
    expect(glyphArtId('smg', 'CB45-MK3')).toBe('arme-cb45-mk3');
    expect(glyphArtId('pistol', 'vulture-50-mk1')).toBe('arme-vulture-50-mk1');
    expect(glyphArtId('rifle', 'lm-249-mk2')).toBe('arme-lm-249-mk2');
  });

  it('une arme inconnue ou un niveau absent de la source retombe sur la classe (rien n’est inventé)', () => {
    expect(glyphArtId('rifle', 'lm-249-mk1')).not.toBe('arme-lm-249-mk1');
    expect(glyphArtId('rifle', 'inconnu-mk1')).toMatch(/^arme-/);
  });

  it('chaque illustration d’objet ciblée par SLUG_ART_131 est au manifeste et sur le disque', () => {
    const ids = new Set(SLUG_ART_131.flatMap(([, , v]) => (typeof v === 'string' ? [v] : [...v])));
    expect(ids.size).toBeGreaterThanOrEqual(70);
    for (const id of ids) {
      expect(available.has(id), id).toBe(true);
      for (const size of [32, 64, 128, 256])
        expect(existsSync(resolve(__dirname, `../public/icons/${id}-${size}.webp`)), `${id}-${size}`).toBe(true);
    }
  });

  it('les clés et cartes numérotées reçoivent toujours une illustration du manifeste (variante stable, jamais nulle)', () => {
    for (const base of ['safe-key', 'room-key', 'keycard']) {
      const seen = new Set<string>();
      for (let n = 1; n <= 60; n++) {
        const id = glyphArtId('key', `${base}-${n}`);
        expect(id, `${base}-${n}`).not.toBeNull();
        expect(available.has(id!), `${base}-${n}`).toBe(true);
        expect(glyphArtId('key', `${base}-${n}`)).toBe(id);
        seen.add(id!);
      }
      expect(seen.size).toBeGreaterThanOrEqual(3);
    }
  });
});
