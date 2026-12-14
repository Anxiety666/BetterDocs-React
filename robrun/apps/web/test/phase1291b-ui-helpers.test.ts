import { describe, expect, it } from 'vitest';
import { fromParam } from '../src/lib/wiki-links';

describe('phase 12.9.1 (suite) : aides de l’interface', () => {
  it('fromParam n’accepte qu’un chemin de recherche de l’encyclopédie (jamais une URL externe)', () => {
    expect(fromParam('/encyclopedie/recherche?type=WEAPON&cat=smg&tri=nom')).toBe('/encyclopedie/recherche?type=WEAPON&cat=smg&tri=nom');
    expect(fromParam('/encyclopedie/recherche')).toBe('/encyclopedie/recherche');
    for (const bad of [
      undefined,
      '',
      'https://exemple.fr/encyclopedie/recherche',
      '//exemple.fr',
      '/admin/configuration',
      '/encyclopedie/recherche/../../admin',
      '/encyclopedie/recherche?x=<script>',
      '/encyclopedie/recherche?q=' + 'a'.repeat(400),
      'javascript:alert(1)',
    ])
      expect(fromParam(bad)).toBeUndefined();
  });
});
