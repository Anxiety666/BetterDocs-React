/**
 * `npx tsx scripts/railway-smoke.ts https://<domaine>` — contrôle de fumée d'un déploiement (Railway, VPS, local).
 * LECTURE SEULE : requêtes GET anonymes, aucune connexion, aucun identifiant, aucun envoi. N'affiche aucun secret.
 * Vérifie : santé, redirection des pages privées vers la connexion, 401 des API privées, en-têtes de sécurité,
 * cookies HttpOnly, absence de fuite de version, pages légales publiques.
 * Code de sortie 1 si au moins un contrôle échoue.
 */
const base = (process.argv[2] ?? '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(base)) {
  process.stderr.write('Usage : npx tsx scripts/railway-smoke.ts https://<domaine>\n');
  process.exit(2);
}

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}
const results: Check[] = [];
const add = (name: string, ok: boolean, detail = '') => results.push({ name, ok, detail });

async function get(path: string): Promise<Response> {
  return fetch(`${base}${path}`, { redirect: 'manual', headers: { 'user-agent': 'robrun-smoke' } });
}

async function main(): Promise<void> {
  const health = await get('/api/health');
  const hb = await health.text();
  add(
    'santé : 200 et {"status":"ok"} uniquement',
    health.status === 200 && hb.replace(/\s/g, '') === '{"status":"ok"}',
    `HTTP ${health.status}`,
  );

  for (const path of ['/tableau-de-bord', '/encyclopedie', '/strategie', '/live', '/admin/configuration', '/finances']) {
    const r = await get(path);
    const loc = r.headers.get('location') ?? '';
    add(
      `page privée ${path} : redirigée vers la connexion`,
      r.status >= 300 && r.status < 400 && /connexion|login|auth/i.test(loc),
      `HTTP ${r.status}`,
    );
  }

  for (const path of ['/api/members', '/api/contributions/leaderboard', '/api/live/updates', '/api/admin/automation/presets']) {
    const r = await get(path);
    add(`API privée ${path} : 401 sans session`, r.status === 401, `HTTP ${r.status}`);
  }

  for (const path of ['/conditions-utilisation', '/confidentialite']) {
    const r = await get(path);
    add(`page légale ${path} : publique (200)`, r.status === 200, `HTTP ${r.status}`);
  }

  const home = await get('/');
  const h = home.headers;
  const csp = h.get('content-security-policy') ?? '';
  add('CSP présente, sans unsafe-inline pour les scripts', csp.includes('script-src') && !/script-src[^;]*'unsafe-inline'/.test(csp));
  add('X-Content-Type-Options: nosniff', (h.get('x-content-type-options') ?? '').toLowerCase() === 'nosniff');
  add('pas d’en-tête X-Powered-By', !h.get('x-powered-by'));
  const cookies = home.headers.getSetCookie();
  add(
    'cookies posés : HttpOnly et Secure si https',
    cookies.every((c) => /HttpOnly/i.test(c) && (base.startsWith('https') ? /Secure/i.test(c) : true)),
    `${cookies.length} cookie(s)`,
  );

  const bad = results.filter((r) => !r.ok);
  for (const r of results) process.stdout.write(`${r.ok ? 'OK ' : 'KO '} ${r.name}${r.detail ? ` — ${r.detail}` : ''}\n`);
  process.stdout.write(`\n${results.length - bad.length}/${results.length} contrôles réussis\n`);
  process.exitCode = bad.length ? 1 : 0;
}

main().catch((e: unknown) => {
  process.stderr.write(`Échec : ${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = 1;
});
