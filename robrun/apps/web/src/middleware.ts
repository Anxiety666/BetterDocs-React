import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, isPublicPath } from '@/lib/constants';

/**
 * 1. Politique de sécurité du contenu (CSP) avec nonce par requête.
 * 2. Redirection rapide des visiteurs sans cookie de session vers la connexion.
 *    Ce n'est qu'un confort : la vérification réelle (session, rôles, permissions) a lieu côté serveur
 *    dans chaque page (requirePage) et chaque route API (guardApi).
 */
export function middleware(req: NextRequest) {
  const dev = process.env.NODE_ENV !== 'production';
  const nonce = btoa(crypto.randomUUID());
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://cdn.discordapp.com https://media.discordapp.net",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');

  const { pathname } = req.nextUrl;
  if (!pathname.startsWith('/api/') && !isPublicPath(pathname) && pathname !== '/' && !req.cookies.has(SESSION_COOKIE)) {
    const login = req.nextUrl.clone();
    login.pathname = '/connexion';
    login.search = '';
    const redirect = NextResponse.redirect(login, 307);
    redirect.headers.set('Cache-Control', 'no-store');
    redirect.headers.set('Content-Security-Policy', csp);
    return redirect;
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set('Content-Security-Policy', csp);
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
