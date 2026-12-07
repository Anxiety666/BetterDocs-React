// Captures d'écran de toutes les pages privées (ordinateur, tablette, téléphone) — manuel, hors CI.
// Faux serveur Discord + `next dev` réel, parcours OAuth2 complet (aucun contournement de connexion) ; le compte utilisé est
// l'administrateur principal du faux serveur. Ne prouve rien sur le comportement avec un vrai Discord.
// Usage : node test-support/capture-pages.cjs <dossier-de-sortie>   (site : http://localhost:3000, faux Discord : :4010,
//         démarré avec E2E_SEED_DEMO=1 E2E_SEED_HEARTBEAT=1 sur une base FRAÎCHE).
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const BASE = process.env.CAPTURE_BASE ?? 'http://localhost:3000';
const OUT = path.resolve(process.argv[2] ?? path.join(__dirname, '..', 'docs', 'captures-phase-6'));
fs.mkdirSync(OUT, { recursive: true });

// CAPTURE_USER : clé du compte du faux Discord (proprio, membre, recrue, capitaine, officier…) ; CAPTURE_ONLY : liste de pages séparées par des virgules.
const ONLY = process.env.CAPTURE_ONLY?.split(',');
const ALL_PAGES = [
  ['tableau-de-bord', '/tableau-de-bord'],
  ['membres', '/membres'],
  ['classement', '/classement?period=all'],
  ['finances', '/finances?period=all'],
  ['banque', '/banque'],
  ['annonces', '/annonces'],
  ['operations', '/operations'],
  ['admin-operations', '/admin/operations'],
  ['aide', '/aide'],
  ['profil', '/profil'],
  ['admin', '/admin'],
  ['admin-permissions', '/admin/permissions'],
  ['admin-annonces', '/admin/annonces'],
  ['admin-configuration', '/admin/configuration'],
  ['admin-bot', '/admin/bot'],
  ['admin-audit', '/admin/audit'],
];

const PAGES = ONLY ? ALL_PAGES.filter(([n]) => ONLY.includes(n)) : ALL_PAGES;

async function login(page) {
  await page.goto(`${BASE}/connexion`);
  await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
  await page.locator(`#as-${process.env.CAPTURE_USER ?? 'proprio'}`).click();
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|operations|annonces|aide|acces-refuse)/, {
    timeout: 30000,
  });
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (page, label) => {
    page.on('pageerror', (e) => errors.push(`${label} :: ${page.url()} :: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/cdn\.discordapp\.com|Failed to load resource/.test(m.text()))
        errors.push(`${label} :: ${page.url()} :: ${m.text()}`);
    });
  };

  // Page de connexion (visiteur non connecté), ordinateur puis téléphone
  for (const [label, opts] of [
    ['bureau', { viewport: { width: 1440, height: 900 } }],
    ['telephone', { ...devices['iPhone 13'] }],
  ]) {
    const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    watch(page, label);
    await page.goto(`${BASE}/connexion`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, `connexion-${label}.png`), fullPage: true });
    await ctx.close();
  }

  const viewports = [
    ['bureau', { viewport: { width: 1440, height: 900 } }, PAGES],
    ['tablette', { ...devices['iPad (gen 7)'] }, PAGES.filter(([n]) => ['tableau-de-bord', 'banque', 'admin-permissions'].includes(n))],
    ['telephone', { ...devices['iPhone 13'] }, PAGES],
  ];
  for (const [label, opts, pages] of viewports) {
    const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 1 });
    // Le guide de bienvenue s'ouvre à la première visite : on le marque « vu » sauf pour la capture dédiée (CAPTURE_GUIDE=1).
    if (process.env.CAPTURE_GUIDE !== '1') await ctx.addInitScript(() => localStorage.setItem('robrun.guide.v1', 'done'));
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    watch(page, label);
    await login(page);
    for (const [name, url] of pages) {
      await page.goto(`${BASE}${url}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) errors.push(`${label} :: ${url} :: défilement horizontal de ${overflow}px`);
      await page.screenshot({ path: path.join(OUT, `${name}-${label}.png`), fullPage: true });
      console.log('capture', `${name}-${label}`);
    }
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(
    path.join(OUT, 'erreurs.txt'),
    errors.length ? errors.join('\n') : 'aucune erreur de console ni de défilement horizontal\n',
  );
  console.log(errors.length ? `${errors.length} problème(s) :\n${errors.join('\n')}` : 'aucune erreur');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
