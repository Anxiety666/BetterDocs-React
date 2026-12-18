import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { glyphKindOf } from '../src/lib/glyph-kind';

/**
 * PHASE 13.4.1 — chaque couple catégorie/type du catalogue (495 objets, relevé du 18/12/2026) reçoit une illustration ORIGINALE dédiée
 * à sa classe (jamais la silhouette générique) : couverture graphique de repli, sans aucune image du jeu.
 */
const rel = JSON.parse(readFileSync(resolve(__dirname, '../../../docs/ressources/types-metaforge-2026-12-18.json'), 'utf8')) as {
  total: number;
  paires: { category: string; type: string; objets: number }[];
};

describe('illustrations originales de repli', () => {
  it('couvre les 495 objets', () => {
    expect(rel.total).toBe(495);
    expect(rel.paires.reduce((a, p) => a + p.objets, 0)).toBe(495);
  });
  it.each(rel.paires.map((p) => [`${p.category} / ${p.type}`, p] as const))('%s a une silhouette dédiée', (_n, p) => {
    expect(glyphKindOf(p.type, p.category)).not.toBe('generic');
  });
  it.each([
    'Fusil d’assaut',
    'Pistolet-mitrailleur',
    'Fusil à pompe',
    'Pistolet',
    'Sac',
    'Protection corporelle',
    'Médicament',
    'Munitions',
    'Grenade',
    'Électronique',
    'Bijouterie',
    'Alcool et tabac',
    'Marchandises',
    'Objet de collection',
    'Matériel médical',
    'Argent liquide',
    'Équipement',
    'Pièces automobiles',
    'Jeton de casino',
    'Clé',
    'Outil',
    'Feuille de cargaison',
    'Preuve',
    'Drogue',
    'Voiture',
    'Hélicoptère',
    'Structure',
    'Mobilier',
    'Amélioration d’établi',
    'Sécurité et raids',
    'Amélioration de véhicule',
  ])('le libellé français « %s » a aussi une silhouette dédiée', (fr) => {
    expect(glyphKindOf(fr)).not.toBe('generic');
  });
  it('distingue les classes d’armes et de matériel', () => {
    expect(glyphKindOf('Assault Rifle', 'weapons')).toBe('rifle');
    expect(glyphKindOf('SMG', 'weapons')).toBe('smg');
    expect(glyphKindOf('Key', 'keys-tools')).toBe('key');
    expect(glyphKindOf('Jewellery', 'valuables')).toBe('jewel');
    expect(glyphKindOf('Ammo', 'ammo-grenades')).toBe('ammo');
    expect(glyphKindOf('Grenade', 'ammo-grenades')).toBe('grenade');
  });
});
