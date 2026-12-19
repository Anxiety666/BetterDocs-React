/** Constantes partagées serveur / middleware (sans dépendance Node). */
const prod = process.env.NODE_ENV === 'production';

// Préfixe __Host- en production : cookie obligatoirement Secure, Path=/, sans attribut Domain.
export const SESSION_COOKIE = prod ? '__Host-rr_session' : 'rr_session';
export const STATE_COOKIE = prod ? '__Host-rr_oauth_state' : 'rr_oauth_state';

/** Chemins accessibles sans session. Tout le reste est privé. */
export const PUBLIC_PATHS = ['/connexion', '/acces-refuse', '/conditions-utilisation', '/confidentialite'];

export function isPublicPath(pathname: string): boolean {
  // `/scenes/` et `/icons/` : illustrations décoratives statiques (page de connexion, vignettes d'embeds Discord) ; aucun contenu privé n'y est servi.
  return (
    PUBLIC_PATHS.includes(pathname) ||
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/health' ||
    pathname.startsWith('/scenes/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/icon.svg' ||
    // Application installable : le manifeste, le service worker et les icônes ne contiennent aucune donnée de membre.
    pathname === '/manifest.webmanifest' ||
    pathname === '/sw.js' ||
    pathname.startsWith('/pwa/')
  );
}
