import { describe, expect, it } from 'vitest';
import { ICON_SIZES, iconSrc, nearestIconSize } from '@/lib/game-icons';

describe('bibliothèque d’icônes (points d’intégration)', () => {
  it('aucune icône générée : rien n’est rendu, aucune URL inventée', () => {
    expect(iconSrc('cat-armes', 32)).toBeNull();
    expect(iconSrc('../../etc/passwd', 32)).toBeNull();
  });
  it('choisit la plus petite taille prévue au moins égale à la demande', () => {
    expect(nearestIconSize(20)).toBe(32);
    expect(nearestIconSize(48)).toBe(48);
    expect(nearestIconSize(100)).toBe(128);
    expect(nearestIconSize(9999)).toBe(512);
    expect(ICON_SIZES).toHaveLength(7);
  });
});
