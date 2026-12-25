import { describe, expect, it } from 'vitest';
import { GLYPH_ART, glyphArtId } from '../src/lib/glyph-kind';
import manifest from '../src/lib/game-icons.manifest.json';

/** 13.7 — variété des illustrations génériques : une silhouette par famille d'arme, jamais confondue avec une image du jeu. */
const FAMILIES: readonly (readonly [Parameters<typeof glyphArtId>[0], string])[] = [
  ['rifle', 'rc-5-56'],
  ['rifle', 'drm-14'],
  ['rifle', 'star-h'],
  ['rifle', 'sr-reaper'],
  ['rifle', 'kl-545'],
  ['rifle', 'lm-249'],
  ['smg', 'cb45'],
  ['smg', 'jp-7'],
  ['smg', 'mc-10'],
  ['smg', 'pdw90'],
  ['smg', 'ap-scalar'],
  ['shotgun', 'harris-500'],
  ['shotgun', 'tag-12k'],
  ['shotgun', 'ordr-12'],
  ['pistol', 'dp-9'],
  ['pistol', 'lbr-44'],
  ['pistol', 'vulture-50'],
];

describe('variété des illustrations génériques (13.7)', () => {
  it('chacune des 17 familles d’armes a sa propre silhouette ; depuis 13.7.1 chaque niveau a en plus sa propre finition', () => {
    const ids = FAMILIES.map(([k, f]) => glyphArtId(k, `${f}-mk${f === 'lm-249' ? 2 : 1}`));
    expect(new Set(ids).size).toBe(FAMILIES.length);
    for (const [k, f] of FAMILIES) {
      if (f === 'lm-249') continue;
      expect(glyphArtId(k, `${f}-mk3`) ?? glyphArtId(k, `${f}-mk2`)).not.toBe(glyphArtId(k, `${f}-mk1`));
      expect(glyphArtId(k, `${f}-mk1`)).toBe(`arme-${f}-mk1`);
    }
  });

  it('toute illustration choisie figure au manifeste (sinon la silhouette au trait reste affichée)', () => {
    const available = new Set((manifest as { available: string[] }).available);
    for (const [k, f] of FAMILIES) expect(available.has(glyphArtId(k, `${f}-mk${f === 'lm-249' ? 2 : 1}`) ?? '')).toBe(true);
    for (const list of Object.values(GLYPH_ART)) for (const id of list) expect(available.has(id)).toBe(true);
  });

  it('les variantes d’une classe sont réparties (pas toujours la même)', () => {
    const slugs = ['fine-wine-bottle', 'black-pirate-bottle', 'omega-bottle', 'x-1', 'x-2', 'x-3', 'x-4', 'x-5', 'x-6'];
    expect(new Set(slugs.map((s) => glyphArtId('bottle', s))).size).toBeGreaterThanOrEqual(3);
  });
});
