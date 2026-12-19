/*
 * Service worker de l'application installable (phase 13.6). RÈGLES DE CONFIDENTIALITÉ — ne pas les assouplir :
 *  1. Seules des ressources STATIQUES PUBLIQUES sont mises en cache (code et polices construits, icônes, illustrations décoratives).
 *  2. Aucune page, aucune réponse d'API, aucune image de carte, aucune réponse avec cookie ou `Cache-Control: no-store|private` n'est jamais stockée.
 *  3. Une navigation passe toujours par le réseau ; hors connexion, une page générique SANS donnée de membre est affichée.
 *  4. Le message `purge` (envoyé à la déconnexion) supprime tous les caches ; `Clear-Site-Data` fait de même côté serveur.
 */
const VERSION = 'v1';
const PREFIX = 'rr-static-';
const CACHE = PREFIX + VERSION;

const STATIC_PREFIXES = ['/_next/static/', '/icons/', '/scenes/', '/pwa/'];

/** Ressource statique publique mise en cache : même origine, GET, chemin de la liste blanche (ou icône du site). */
function isCacheableUrl(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.search && !url.pathname.startsWith('/_next/static/')) return false;
  return url.pathname === '/icon.svg' || STATIC_PREFIXES.some((p) => url.pathname.startsWith(p));
}

/** Une réponse n'est stockée que si elle est réussie, sans cookie et non marquée privée. */
function isCacheableResponse(res) {
  if (!res || res.status !== 200 || res.type === 'opaque' || res.type === 'opaqueredirect' || res.redirected) return false;
  if (res.headers.has('set-cookie')) return false;
  const cc = (res.headers.get('cache-control') || '').toLowerCase();
  return !/(no-store|private)/.test(cc);
}

const OFFLINE_HTML =
  '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<meta name="color-scheme" content="dark"><title>Hors connexion</title>' +
  '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0a0b;color:#e8e8ea;font:16px/1.5 system-ui,sans-serif}' +
  'main{max-width:28rem;padding:1.5rem}h1{font-size:1.4rem;margin:0 0 .75rem}p{margin:.5rem 0;color:#b4b4ba}' +
  'a{display:inline-block;margin-top:1rem;padding:.75rem 1.25rem;min-height:44px;box-sizing:border-box;border-radius:10px;background:#e8e8ea;color:#0a0a0b;text-decoration:none;font-weight:600}</style>' +
  '</head><body><main><img src="/icons/vide-hors-ligne-128.webp" width="96" height="96" alt=""><h1>Vous êtes hors connexion</h1>' +
  "<p>Cet espace est privé : ses pages ne sont jamais conservées sur votre téléphone. Rien de personnel n'est stocké pour une consultation hors ligne.</p>" +
  '<p>Reconnectez-vous au réseau, puis réessayez.</p><a href="/">Réessayer</a></main></body></html>';

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'",
    },
  });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'purge') {
    event.waitUntil(caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n)))));
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') {
    // Réseau uniquement : jamais de page privée servie depuis un cache.
    event.respondWith(fetch(req).catch(() => offlineResponse()));
    return;
  }
  if (!isCacheableUrl(url)) return; // API, images de carte, pages RSC… : le navigateur gère seul (aucun stockage ici)
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (isCacheableResponse(res)) await cache.put(req, res.clone());
      return res;
    })(),
  );
});
