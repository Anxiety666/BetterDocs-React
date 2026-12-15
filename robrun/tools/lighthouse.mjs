// Mesures Lighthouse (LCP, CLS, TBT, poids JS/ressources, requêtes, accessibilité, bonnes pratiques) — ordinateur et téléphone.
// Usage : node lighthouse.mjs --mode=dev|prod [--base=http://localhost:3000] [--runs=3] [--filter=regex] [--out=reports/lighthouse-dev.json]
// IMPORTANT : « dev » = serveur de développement Next (non optimisé : JS non minifié, compilation à la demande) → mesures INDICATIVES.
//             « prod » = `next build` + `next start` : vraie version de production, MAIS sur cette machine (pas Railway : réseau, CPU et région différents).
// Pages authentifiées : session ouverte dans le navigateur piloté (faux Discord de DÉMONSTRATION, uniquement en mode dev).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { PAGES, PUBLIC_PAGES } from './lib/pages.mjs';
import { DEMO_MEMBER_ID } from './lib/session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const MODE = arg('mode', 'dev');
const BASE = arg('base', 'http://localhost:3000');
const RUNS = Number(arg('runs', '3'));
const FILTER = new RegExp(arg('filter', '.'));
const OUT = arg('out', `reports/lighthouse-${MODE}.json`);
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(BASE))
  throw new Error('--base refusé : seul localhost/127.0.0.1 est autorisé (session de démonstration).');
const PORT = 9333;
// Échantillon représentatif (pages publiques et pages lourdes) ; en production seule la connexion est atteignable sans Discord réel.
const SAMPLE = new Set([
  'connexion',
  'accueil',
  'encyclopedie-armes',
  'fiche-guide',
  'academy',
  'strategy',
  'intelligence',
  'classement',
  'admin-automatisation',
]);

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const FORM = {
  desktop: { config: desktopConfig, label: 'ordinateur' },
  mobile: { config: undefined, label: 'téléphone (émulation Moto G Power, 4G simulée)' },
};

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-'));
const ctx = await chromium.launchPersistentContext(userDataDir, { args: [`--remote-debugging-port=${PORT}`, '--no-sandbox'] });
const page = ctx.pages()[0] ?? (await ctx.newPage());
const rolePages = new Map();
for (const [role, p, name] of [...PUBLIC_PAGES, ...PAGES]) {
  if (!SAMPLE.has(name) || !FILTER.test(name)) continue;
  if (MODE === 'prod' && role) continue; // pas de session sans Discord réel en production
  if (!rolePages.has(role)) rolePages.set(role, []);
  rolePages.get(role).push([p.replace('@premier', DEMO_MEMBER_ID), name]);
}

const rows = [];
for (const [role, pages] of rolePages) {
  await ctx.clearCookies();
  if (role) {
    await page.goto(`${BASE}/connexion`);
    await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
    await page.locator(`#as-${role}`).click();
    await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 30000 });
  }
  for (const [p, name] of pages) {
    await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 90000 }).catch(() => {}); // échauffement (compilation en dev, caches en prod)
    for (const [factor, def] of Object.entries(FORM)) {
      const runs = [];
      for (let i = 0; i < RUNS; i += 1) {
        const r = await lighthouse(
          `${BASE}${p}`,
          {
            port: PORT,
            output: 'json',
            logLevel: 'error',
            onlyCategories: ['performance', 'accessibility', 'best-practices'],
            disableStorageReset: Boolean(role),
          },
          def.config,
        );
        const a = r.lhr.audits;
        const sum = a['resource-summary']?.details?.items ?? [];
        const by = (t) => sum.find((x) => x.resourceType === t) ?? { transferSize: 0, requestCount: 0 };
        runs.push({
          perf: Math.round((r.lhr.categories.performance.score ?? 0) * 100),
          a11y: Math.round((r.lhr.categories.accessibility.score ?? 0) * 100),
          bp: Math.round((r.lhr.categories['best-practices'].score ?? 0) * 100),
          fcp: a['first-contentful-paint'].numericValue,
          lcp: a['largest-contentful-paint'].numericValue,
          cls: a['cumulative-layout-shift'].numericValue,
          tbt: a['total-blocking-time'].numericValue,
          si: a['speed-index'].numericValue,
          load: a.interactive?.numericValue,
          jsKB: by('script').transferSize / 1024,
          totalKB: by('total').transferSize / 1024,
          requests: by('total').requestCount,
          runtimeError: r.lhr.runtimeError?.code ?? null,
        });
      }
      const m = (k) => median(runs.map((x) => x[k]));
      const row = {
        page: name,
        path: p,
        factor,
        label: def.label,
        mode: MODE,
        runs: RUNS,
        perf: m('perf'),
        a11y: m('a11y'),
        bp: m('bp'),
        fcp: Math.round(m('fcp')),
        lcp: Math.round(m('lcp')),
        cls: Number(m('cls').toFixed(3)),
        tbt: Math.round(m('tbt')),
        si: Math.round(m('si')),
        tti: Math.round(m('load') ?? 0),
        jsKB: Math.round(m('jsKB')),
        totalKB: Math.round(m('totalKB')),
        requests: m('requests'),
        errors: runs.filter((x) => x.runtimeError).length,
      };
      rows.push(row);
      console.log(
        `${MODE} ${factor.padEnd(7)} ${name.padEnd(22)} perf=${row.perf} a11y=${row.a11y} bp=${row.bp} LCP=${row.lcp}ms CLS=${row.cls} TBT=${row.tbt}ms JS=${row.jsKB}Ko total=${row.totalKB}Ko req=${row.requests}`,
      );
    }
  }
}
await ctx.close();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(
  OUT,
  JSON.stringify(
    {
      mode: MODE,
      base: BASE,
      runs: RUNS,
      host: { cpus: os.cpus().length, node: process.version },
      generatedAt: new Date().toISOString(),
      rows,
    },
    null,
    2,
  ),
);
console.log('Écrit', OUT);
