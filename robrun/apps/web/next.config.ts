import type { NextConfig } from 'next';

const isProd = process.env.NODE_ENV === 'production';

/** Routes du flux OAuth2 (/api/auth/login, /callback, /logout) et toutes les autres. Voir `headers()`. */
const AUTH_SOURCE = '/api/auth/:path*';
const OTHER_SOURCE = '/((?!api/auth(?:/|$)).*)';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Les paquets partagés sont publiés en TypeScript source dans le monorepo.
  transpilePackages: ['@robrun/core', '@robrun/db'],
  serverExternalPackages: ['@prisma/client'],
  eslint: { ignoreDuringBuilds: true },
  headers() {
    // La CSP (avec nonce) est posée par src/middleware.ts ; ici, les en-têtes statiques.
    // Next fusionne les règles qui correspondent à une même URL et la dernière valeur l'emporte : une règle générale
    // écraserait donc le `Referrer-Policy: no-referrer` des routes d'authentification (le retour OAuth2 porte `code` et
    // `state` dans l'URL). Les deux règles ci-dessous sont DISJOINTES : chaque URL reçoit exactement une politique.
    const common = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
      ...(isProd ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
    ];
    return Promise.resolve([
      { source: AUTH_SOURCE, headers: [...common, { key: 'Referrer-Policy', value: 'no-referrer' }] },
      // Illustrations décoratives (noms de fichiers stables, sans empreinte) : une journée en cache, puis revalidation en arrière-plan.
      {
        source: '/scenes/:path*',
        headers: [
          ...common,
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
      // Service worker : jamais mis en cache par le navigateur (une mise à jour doit être vue à la visite suivante), portée = tout le site.
      {
        source: '/sw.js',
        headers: [
          ...common,
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      { source: OTHER_SOURCE, headers: [...common, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] },
    ]);
  },
};

export default nextConfig;
