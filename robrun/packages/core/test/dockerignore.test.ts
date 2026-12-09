import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// 10.7 — `**/test` dans .dockerignore retirait aussi les routes API Next.js nommées « test » de l'image (404 en production).
// Contrôle STATIQUE du contexte de build ; le contrôle sur l'image réellement construite est `scripts/check-image-routes.sh` (CI).
const root = path.resolve(import.meta.dirname, '../../..');
const patterns = readFileSync(path.join(root, '.dockerignore'), 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#') && !l.startsWith('!'));

/** Motif .dockerignore (sous-ensemble : `*`, `**`) → expression régulière ancrée sur le chemin relatif. */
function matches(pattern: string, rel: string): boolean {
  const re = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '@@DIR@@')
    .replace(/\*\*/g, '@@ANY@@')
    .replace(/\*/g, '[^/]*')
    .replace(/@@DIR@@/g, '(?:.*/)?')
    .replace(/@@ANY@@/g, '.*');
  return new RegExp(`^${re}(?:/.*)?$`).test(rel);
}
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(path.relative(root, p).split(path.sep).join('/'));
  }
  return out;
}

describe('10.7 — .dockerignore', () => {
  it('aucun motif générique « **/test » : seuls les vrais répertoires de tests sont exclus', () => {
    expect(patterns.filter((p) => /^\*\*\/tests?$/.test(p))).toEqual([]);
    expect(patterns).toEqual(expect.arrayContaining(['apps/*/test', 'packages/*/test']));
  });

  it('aucune route ni page du site (apps/web/src/app) n’est exclue du contexte de build', () => {
    const files = walk(path.join(root, 'apps/web/src')).filter((f) => /\/(route\.ts|page\.tsx|layout\.tsx)$/.test(f));
    expect(files.some((f) => f.includes('/api/admin/automation/[key]/test/route.ts'))).toBe(true);
    expect(files.filter((f) => patterns.some((p) => matches(p, f)))).toEqual([]);
  });

  it('tout le code source de l’application reste dans le contexte ; les tests en sont exclus', () => {
    const src = walk(path.join(root, 'apps')).concat(walk(path.join(root, 'packages')));
    const excluded = src.filter((f) => !f.includes('node_modules') && patterns.some((p) => matches(p, f)));
    expect(excluded.filter((f) => !/^(apps|packages)\/[^/]+\/(test|\.next)\//.test(f))).toEqual([]);
    expect(excluded.some((f) => f.startsWith('apps/web/test/'))).toBe(true);
  });
});
