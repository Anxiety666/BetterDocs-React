import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';

/**
 * Non-régression : l'en-tête Referrer-Policy servi par Next ne doit pas écraser celui des routes d'authentification
 * (le retour OAuth2 porte `code` et `state` dans l'URL). Next fusionne les règles `headers()` qui correspondent à une même
 * URL : elles doivent donc être DISJOINTES. Cette vérification porte sur la configuration ; le comportement du serveur de
 * production a été relevé séparément (voir docs/RAPPORT-PHASE-1.2.md).
 */
interface Rule {
  source: string;
  headers: { key: string; value: string }[];
}

function matches(source: string, path: string): boolean {
  // Les deux seules formes utilisées : `/préfixe/:path*` et une expression régulière brute.
  if (source.endsWith('/:path*')) {
    const prefix = source.slice(0, -'/:path*'.length);
    return path === prefix || path.startsWith(`${prefix}/`);
  }
  return new RegExp(`^${source}$`).test(path);
}

describe('en-têtes HTTP statiques (next.config)', () => {
  it('chaque URL reçoit exactement UNE règle, donc une seule politique de Referer', async () => {
    const rules = (await nextConfig.headers!()) as Rule[];
    const paths = [
      '/api/auth/login',
      '/api/auth/callback',
      '/api/auth/logout',
      '/api/auth',
      '/api/authx',
      '/api/health',
      '/api/admin/roles',
      '/connexion',
      '/tableau-de-bord',
      '/',
    ];
    for (const path of paths) {
      expect(rules.filter((r) => matches(r.source, path)).length, path).toBe(1);
    }
  });

  it('les routes d’authentification utilisent no-referrer, les autres strict-origin-when-cross-origin', async () => {
    const rules = (await nextConfig.headers!()) as Rule[];
    const policy = (path: string) => rules.find((r) => matches(r.source, path))?.headers.find((h) => h.key === 'Referrer-Policy')?.value;
    for (const p of ['/api/auth/login', '/api/auth/callback', '/api/auth/logout']) expect(policy(p), p).toBe('no-referrer');
    for (const p of ['/connexion', '/api/health', '/api/authx', '/admin']) expect(policy(p), p).toBe('strict-origin-when-cross-origin');
  });

  it('toutes les autres protections statiques sont présentes pour les deux familles de routes', async () => {
    const rules = (await nextConfig.headers!()) as Rule[];
    for (const r of rules) {
      const keys = r.headers.map((h) => h.key);
      for (const k of [
        'X-Content-Type-Options',
        'X-Frame-Options',
        'Permissions-Policy',
        'Cross-Origin-Opener-Policy',
        'Cross-Origin-Resource-Policy',
      ]) {
        expect(keys, `${r.source} ${k}`).toContain(k);
      }
      expect(new Set(keys).size, `${r.source} : clés dupliquées`).toBe(keys.length);
    }
  });
});
