import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildLabel, currentCommit, sameBuild } from '../src/build-info';
import { ROBRUN_VERSION } from '../src/version';

const SHA = 'a'.repeat(40);

describe('version et commit affichés dans l’administration', () => {
  it('lit le commit dans .git (branche, HEAD détaché) et ignore les valeurs invalides', () => {
    const root = mkdtempSync(join(tmpdir(), 'bi-'));
    mkdirSync(join(root, '.git', 'refs', 'heads'), { recursive: true });
    writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    writeFileSync(join(root, '.git', 'refs', 'heads', 'main'), `${SHA}\n`);
    expect(currentCommit(root, {})).toBe(SHA);
    writeFileSync(join(root, '.git', 'HEAD'), `${'b'.repeat(40)}\n`);
    expect(currentCommit(root, {})).toBe('b'.repeat(40));
    writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/../../etc\n');
    expect(currentCommit(root, {})).toBeNull();
    expect(currentCommit(mkdtempSync(join(tmpdir(), 'bi-')), {})).toBeNull();
    expect(currentCommit(root, { GIT_COMMIT_SHA: 'pas un sha' })).toBeNull();
    expect(currentCommit(root, { GIT_COMMIT_SHA: SHA })).toBe(SHA);
  });
  it('le libellé du bot tient dans 40 caractères et la comparaison détecte un bot non redémarré', () => {
    expect(buildLabel(SHA)).toBe(`${ROBRUN_VERSION}+aaaaaaa`);
    expect(buildLabel(null)).toBe(ROBRUN_VERSION);
    expect(sameBuild(SHA, buildLabel(SHA))).toBe(true);
    expect(sameBuild(SHA, buildLabel('c'.repeat(40)))).toBe(false);
    expect(sameBuild(null, buildLabel(SHA))).toBe(true);
    expect(sameBuild(SHA, '0.0.1')).toBe(false);
    expect(sameBuild(SHA, null)).toBe(true);
  });
});
