import { describe, expect, it } from 'vitest';
import { PERMISSION_DEFINITIONS, RECOMMENDED_PACKS, packIsSafe, suggestPack } from '../src';

describe('phase 12.8 — packs de droits recommandés', () => {
  it('ne contiennent jamais un droit sensible, financier ou d’administration', () => {
    for (const pack of RECOMMENDED_PACKS) {
      expect(packIsSafe(pack)).toBe(true);
      for (const perm of pack.permissions) {
        const def = PERMISSION_DEFINITIONS.find((d) => d.key === perm);
        expect(def?.sensitive).toBe(false);
        expect(perm).not.toMatch(
          /^(contributions|treasury|corrections|sessions|admin|permissions|settings|privacy|reminders|automation)\./,
        );
      }
    }
  });
  it('le pack Savoir donne l’accès à l’Académie (wiki.view)', () => {
    const savoir = RECOMMENDED_PACKS.find((pack) => pack.id === 'savoir');
    expect(savoir?.permissions).toContain('wiki.view');
  });
  it('suggestPack n’ajoute que ce qui manque et ne retire rien', () => {
    const pack = RECOMMENDED_PACKS[0]!;
    const s = suggestPack(['dashboard.view', 'wiki.view'], pack);
    expect(s.toAdd).toEqual([]);
    expect(s.alreadyHas).toContain('wiki.view');
    expect(suggestPack([], pack).toAdd).toEqual([...pack.permissions]);
  });
});
