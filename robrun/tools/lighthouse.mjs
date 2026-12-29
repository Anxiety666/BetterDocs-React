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
import { mintSession } from './lib/prod-session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const MODE = arg('mode', 'dev');
const BASE = arg('base', 'http://localhost:3000');
const RUNS = Number(arg('runs', '3'));
const FILTER = new RegExp(arg('filter', '.'));
const OUT = arg('out', `reports/lighthouse-${MODE}.json`);
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(BASE))
  throw new Error('--base refusé : seul localhost/127.0.0.1 est autorisé (session de démonstration).');
const PORT = 9333;
// --auth=minted (mode prod seulement) : session de membre créée en base de DÉMONSTRATION (voir lib/prod-session.mjs). Variables : MINT_DB_PASSWORD, MINT_SESSION_SECRET.
const MINTED = arg('auth', '') === 'minted';
if (MINTED && MODE !== 'prod') throw new Error("--auth=minted n'a de sens qu'avec --mode=prod");
// Échantillon représentatif (pages publiques et pages lourdes) ; en production seule la connexion est atteignable sans Discord réel.
const SAMPLE = new Set([
  'connexion',
  'accueil',
  'encyclopedie-armes',
  'fiche-guide',
  'academy',
  'academy-armes',
  'fiche-arme',
  'strategy-comparateur',
  'strategy',
  'intelligence',
  'classement',
  'progression',
  'progression-accomplissements',
  'progression-defis',
  'admin-automatisation',
  'admin-autopilot',
  'commandement',
  'commandement-preparation',
  'commandement-calendrier',
  'commandement-missions',
  'commandement-escouades',
  'encyclopedie',
  'membres',
  'atelier-identite',
  'atelier-collection',
  'admin-identite',
  'admin-discord',
  'admin-moderation',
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
  if (MODE === 'prod' && role && !(MINTED && ['membre', ...arg('roles', '').split(',')].includes(role))) continue; // production : seules les pages de membre (permissions ordinaires) avec une session fabriquée
  if (!rolePages.has(role)) rolePages.set(role, []);
  rolePages.get(role).push([p.replace('@premier', DEMO_MEMBER_ID), name]);
}

const rows = [];
const failures = [];
const PAGE_TIMEOUT_MS = Number(arg('page-timeout', '300')) * 1000; // 5 min par page et par format
const a0 = (r, k) => r.lhr.audits[k]?.numericValue;
// Résultats enregistrés au fil de l'eau : un arrêt (délai, conteneur, plantage) ne perd jamais les pages déjà mesurées.
const saveProgress = () => {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(
    OUT,
    JSON.stringify({ mode: MODE, base: BASE, runs: RUNS, partial: true, generatedAt: new Date().toISOString(), rows, failures }, null, 2),
  );
};
let activeMint = null;
for (const [role, pages] of rolePages) {
  await ctx.clearCookies();
  activeMint?.stop();
  let minted = null;
  if (role && MODE === 'prod') {
    minted = mintSession({
      conn: {
        host: 'localhost',
        port: 5432,
        user: 'robrun_app',
        password: process.env.MINT_DB_PASSWORD ?? '',
        db: arg('db', 'robrun_ui127_test'),
      },
      secret: process.env.MINT_SESSION_SECRET ?? '',
      userId: arg('user', DEMO_MEMBER_ID),
      refreshMs: Number(arg('refresh-ms', '20000')), // 5000 pour une page à permission sensible (fraîcheur 10 s) : ce module joue le rôle de la réconciliation du bot
    });
    activeMint = minted;
    await ctx.addCookies([
      { name: '__Host-rr_session', value: minted.token, domain: 'localhost', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' },
    ]);
  } else if (role) {
    await page.goto(`${BASE}/connexion`);
    await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
    await page.locator(`#as-${role}`).click();
    await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 30000 });
  }
  for (const [p, name] of pages) {
    const warm = await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 90000 }).catch(() => null); // échauffement (compilation en dev, caches en prod)
    if (role && warm && (warm.status() !== 200 || /\/connexion|acces-refuse/.test(page.url()))) {
      console.log(
        `ignoré ${name} : ${warm.status()} ${new URL(page.url()).pathname} (session ou droits insuffisants : la mesure serait celle d'une page d'erreur)`,
      );
      continue;
    }
    for (const [factor, def] of Object.entries(FORM)) {
      const runs = [];
      const deadline = Date.now() + PAGE_TIMEOUT_MS; // délai maximal par page et par format
      let failure = null;
      for (let i = 0; i < RUNS && !failure; i += 1) {
        const left = deadline - Date.now();
        if (left <= 0) {
          failure = 'délai de 5 min dépassé';
          break;
        }
        let timer;
        const r = await Promise.race([
          lighthouse(
            `${BASE}${p}`,
            {
              port: PORT,
              output: 'json',
              logLevel: 'error',
              onlyCategories: ['performance', 'accessibility', 'best-practices'],
              disableStorageReset: Boolean(role),
            },
            def.config,
          ),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(null), left);
          }),
        ])
          .catch((e) => {
            failure = `erreur Lighthouse : ${String(e?.message ?? e).slice(0, 120)}`;
            return null;
          })
          .finally(() => clearTimeout(timer));
        if (!r) {
          failure ??= 'délai de 5 min dépassé';
          break;
        }
        if (r.lhr.runtimeError || a0(r, 'largest-contentful-paint') === undefined) {
          failure = `mesure invalide (${r.lhr.runtimeError?.code ?? 'LCP absent'})`;
          break;
        }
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
      if (failure || runs.length === 0) {
        console.log(`ÉCHEC ${name} (${factor}) : ${failure ?? 'aucune mesure'} — page ignorée, on continue`);
        failures.push({ page: name, path: p, factor, cause: failure ?? 'aucune mesure' });
        saveProgress();
        continue;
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
      saveProgress();
      console.log(
        `${MODE} ${factor.padEnd(7)} ${name.padEnd(22)} perf=${row.perf} a11y=${row.a11y} bp=${row.bp} LCP=${row.lcp}ms CLS=${row.cls} TBT=${row.tbt}ms JS=${row.jsKB}Ko total=${row.totalKB}Ko req=${row.requests}`,
      );
    }
  }
}
activeMint?.stop(); // la session de mesure est supprimée de la base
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
      failures,
    },
    null,
    2,
  ),
);
console.log('Écrit', OUT);
