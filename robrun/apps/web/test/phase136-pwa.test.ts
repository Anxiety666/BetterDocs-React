import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { isPublicPath } from '../src/lib/constants';

/**
 * Phase 13.6 — confidentialité du service worker : on l'exécute dans un bac à sable avec de faux `caches`/`fetch` et on vérifie
 * qu'aucune page, réponse d'API ou réponse privée n'est jamais stockée, que la navigation passe par le réseau, que la purge vide tout.
 */
const SRC = fs.readFileSync(path.resolve(__dirname, '../public/sw.js'), 'utf8');
const ORIGIN = 'https://clan.example';

interface Harness {
  stores: Map<string, Map<string, Response>>;
  handlers: Record<string, ((e: unknown) => void)[]>;
  fetchImpl: { fn: (req: Request) => Promise<Response> };
  fire(type: 'fetch', req: Request): Promise<{ responded: boolean; response?: Response }>;
  message(data: unknown): Promise<void>;
}

function boot(): Harness {
  const stores = new Map<string, Map<string, Response>>();
  const handlers: Record<string, ((e: unknown) => void)[]> = {};
  const fetchImpl = { fn: (_r: Request): Promise<Response> => Promise.resolve(new Response('ok')) };
  const caches = {
    open: (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name)!;
      return Promise.resolve({
        match: (r: Request) => Promise.resolve(m.get(r.url)),
        put: (r: Request, res: Response) => {
          m.set(r.url, res);
          return Promise.resolve();
        },
      });
    },
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (n: string) => Promise.resolve(stores.delete(n)),
  };
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (t: string, h: (e: unknown) => void) => ((handlers[t] ??= []).push(h), undefined),
    skipWaiting: () => undefined,
    clients: { claim: () => Promise.resolve() },
  };
  vm.runInNewContext(SRC, { self, caches, fetch: (r: Request) => fetchImpl.fn(r), Response, URL });
  return {
    stores,
    handlers,
    fetchImpl,
    async fire(_type, req) {
      let responded = false;
      let response: Promise<Response> | undefined;
      for (const h of handlers.fetch ?? [])
        h({
          request: req,
          respondWith: (p: Promise<Response>) => {
            responded = true;
            response = Promise.resolve(p);
          },
        });
      return { responded, response: response ? await response : undefined };
    },
    async message(data) {
      const pending: Promise<unknown>[] = [];
      for (const h of handlers.message ?? []) h({ data, waitUntil: (p: Promise<unknown>) => pending.push(p) });
      await Promise.all(pending);
    },
  };
}

const get = (p: string, mode: RequestMode = 'cors') => {
  const r = new Request(`${ORIGIN}${p}`, { method: 'GET' });
  Object.defineProperty(r, 'mode', { value: mode });
  return r;
};

describe('service worker — confidentialité', () => {
  it('une navigation passe par le réseau, n’est jamais stockée, et hors connexion affiche une page générique sans donnée', async () => {
    const h = boot();
    h.fetchImpl.fn = () => Promise.resolve(new Response('<html>PRIVÉ</html>', { headers: { 'content-type': 'text/html' } }));
    const online = await h.fire('fetch', get('/finances', 'navigate'));
    expect(online.responded).toBe(true);
    expect(await online.response!.text()).toContain('PRIVÉ');
    expect(h.stores.size).toBe(0);
    h.fetchImpl.fn = () => Promise.reject(new Error('offline'));
    const off = await h.fire('fetch', get('/finances', 'navigate'));
    expect(off.response!.status).toBe(503);
    const body = await off.response!.text();
    expect(body).toContain('hors connexion');
    expect(off.response!.headers.get('cache-control')).toBe('no-store');
    expect(h.stores.size).toBe(0);
  });

  it('les routes d’API, la carte PNG et les pages de données ne sont jamais interceptées', async () => {
    const h = boot();
    for (const p of ['/api/identity/card', '/api/members', '/api/search?q=x', '/membres/abc?_rsc=1', '/finances', '/admin/audit']) {
      const r = await h.fire('fetch', get(p));
      expect(r.responded, p).toBe(false);
    }
    expect(h.stores.size).toBe(0);
  });

  it('les requêtes autres que GET et les autres origines sont ignorées', async () => {
    const h = boot();
    const post = new Request(`${ORIGIN}/_next/static/a.js`, { method: 'POST' });
    expect((await h.fire('fetch', post)).responded).toBe(false);
    const ext = new Request('https://cdn.discordapp.com/avatars/1/a.png');
    expect((await h.fire('fetch', ext)).responded).toBe(false);
  });

  it('une ressource statique publique est mise en cache ; une réponse privée ou avec cookie ne l’est pas', async () => {
    const h = boot();
    h.fetchImpl.fn = () => Promise.resolve(new Response('js', { headers: { 'cache-control': 'public, max-age=31536000, immutable' } }));
    await h.fire('fetch', get('/_next/static/chunks/app.js'));
    expect([...h.stores.values()][0]?.size).toBe(1);
    h.fetchImpl.fn = () => Promise.resolve(new Response('x', { headers: { 'cache-control': 'private, no-store' } }));
    await h.fire('fetch', get('/icons/niveau-1-128.webp'));
    h.fetchImpl.fn = () => Promise.resolve(new Response('y', { headers: { 'set-cookie': 'a=b' } }));
    await h.fire('fetch', get('/scenes/accueil.webp'));
    h.fetchImpl.fn = () => Promise.resolve(new Response('z', { status: 404 }));
    await h.fire('fetch', get('/pwa/icon-192.png'));
    expect([...h.stores.values()][0]?.size).toBe(1);
  });

  it('le message purge supprime tous les caches', async () => {
    const h = boot();
    h.fetchImpl.fn = () => Promise.resolve(new Response('js', { headers: { 'cache-control': 'public, max-age=60' } }));
    await h.fire('fetch', get('/_next/static/chunks/app.js'));
    expect(h.stores.size).toBe(1);
    await h.message({ type: 'purge' });
    expect(h.stores.size).toBe(0);
  });
});

describe('application installable — chemins publics', () => {
  it('manifeste, service worker et icônes sont publics ; aucune page de données ne l’est devenue', () => {
    for (const p of ['/manifest.webmanifest', '/sw.js', '/pwa/icon-192.png']) expect(isPublicPath(p), p).toBe(true);
    for (const p of ['/en-partie', '/finances', '/api/search', '/api/identity/card', '/hors-connexion-prive'])
      expect(isPublicPath(p), p).toBe(false);
  });
});
