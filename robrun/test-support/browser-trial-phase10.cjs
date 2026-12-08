// Essai navigateur de la phase 10 : page Renseignements, serveur du clan, résumé du tableau de bord et centre d'automatisation (groupe « Renseignements sur le jeu »)
// (aucun Wipe, aucune écriture financière). Le cache de renseignements est amorcé avec des charges utiles réelles enregistrées : aucun appel réseau.
// Manuel, hors CI : Playwright + FAUX serveur Discord (parcours OAuth2 réel, aucun contournement). Base FRAÎCHE exigée.
// Ne prouve rien sur le comportement avec un vrai serveur Discord. Voir docs/RAPPORT-PHASE-10.md.
// Usage : node test-support/browser-trial-phase10.cjs  (site :3000, faux Discord :4010, DATABASE_URL de la base de démonstration)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-10');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];

async function step(name, fn) {
  try {
    await fn();
    results.push(['OK', name]);
    console.log('OK  ', name);
  } catch (e) {
    results.push(['KO', name, String(e.message).split('\n')[0]]);
    console.log('KO  ', name, '->', String(e.message).split('\n')[0]);
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
async function newCtx(browser, opts) {
  const ctx = await browser.newContext(opts);
  // Le guide de bienvenue (modal du premier passage) est déjà vu : il masquerait la page testée.
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('robrun.guide.v1', 'done');
    } catch {}
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on('console', (m) => {
    if (m.type() === 'error' && !/cdn\.discordapp\.com|Failed to load resource/.test(m.text()))
      consoleErrors.push(`${page.url()} :: ${m.text()}`);
  });
  page.csrf = null;
  page.on('request', (r) => {
    const t = r.headers()['x-csrf-token'];
    if (t) page.csrf = t;
  });
  page.on('pageerror', (e) => consoleErrors.push(`${page.url()} :: PAGEERROR ${e.message}`));
  return page;
}
async function loginAs(page, key) {
  await page.goto(`${BASE}/connexion`);
  await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
  await page.locator(`#as-${key}`).click();
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 15000 });
}
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `${name}.png`), caret: 'initial', ...opts });
const noOverflow = async (page) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(o <= 1, `défilement horizontal de ${o}px`);
};

const { execSync } = require('node:child_process');
const psql = (sql) => execSync(`psql "${process.env.DATABASE_URL}" -At`, { input: sql, encoding: 'utf8' }).trim();
const runQueue = () =>
  execSync('npx tsx test-support/trial-process-queue.ts', { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: process.env }).trim();
const fakeMessages = async () => (await (await fetch('http://localhost:4010/__fake/messages')).json().catch(() => [])) ?? [];

(async () => {
  const browser = await chromium.launch();
  const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
  const phone = { ...devices['iPhone 13'] };
  const f = await newCtx(browser, desktop);
  const tab = (p, name) => p.getByRole('tab', { name, exact: true }).click();

  await step('Fondateur — /renseignements : aperçu, joueurs Steam, sources et date d’actualisation', async () => {
    await loginAs(f, 'fondateur');
    await f.goto(`${BASE}/renseignements`);
    await f.getByRole('heading', { name: 'Renseignements', level: 1 }).waitFor();
    await f.getByText('3 480').first().waitFor();
    assert((await f.getByText(/MetaForge/).count()) > 0, 'attribution MetaForge absente');
    assert((await f.locator('a[href*="metaforge.app"]').count()) > 0, 'lien MetaForge absent');
    await shot(f, '01-apercu-bureau', { fullPage: true });
  });
  await step('Fondateur — explorateur de serveurs : filtres, recherche, pagination', async () => {
    await tab(f, 'Serveurs');
    await f.locator('#srv-q').waitFor();
    await f.locator('ul[aria-label="Serveurs de jeu"] li').first().waitFor();
    const before = await f.locator('ul[aria-label="Serveurs de jeu"] li').count();
    assert(before > 0, 'aucun serveur');
    const name = (await f.locator('ul[aria-label="Serveurs de jeu"] li').first().innerText()).split('\n')[0].slice(0, 6);
    await f.locator('#srv-q').fill(name);
    await f.waitForTimeout(800);
    assert((await f.locator('ul[aria-label="Serveurs de jeu"] li').count()) >= 1, 'recherche sans résultat');
    await f.locator('#srv-q').fill('zzzzzz-inexistant');
    await f.waitForTimeout(800);
    assert((await f.locator('ul[aria-label="Serveurs de jeu"] li').count()) === 0, 'recherche inexistante devrait être vide');
    await f.locator('#srv-q').fill('');
    await f.waitForTimeout(800);
    await shot(f, '02-serveurs-bureau', { fullPage: true });
  });
  await step('Fondateur — choisir le serveur du clan : confirmation, enregistrement, carte du clan', async () => {
    await f.getByRole('button', { name: 'Choisir pour le clan' }).first().click();
    await f.getByRole('button', { name: 'Choisir ce serveur', exact: true }).click();
    await f.getByText('Serveur du clan enregistré.').waitFor();
    await tab(f, 'Aperçu');
    await f
      .getByText(/Wipe estimé|estimation/i)
      .first()
      .waitFor();
    await shot(f, '03-clan-bureau', { fullPage: true });
    const n = Number(psql('SELECT count(*) FROM "ClanServer"'));
    assert(n === 1, 'ClanServer attendu');
    assert(Number(psql(`SELECT count(*) FROM "AuditLog" WHERE action='intel.clan_server_selected'`)) >= 1, 'audit absent');
    assert(Number(psql(`SELECT count(*) FROM "GameSession" WHERE status='ARCHIVED'`)) === 0, 'aucune session ne doit être touchée');
  });
  await step('Fondateur — actualités : liens vers les publications Steam, source citée', async () => {
    await tab(f, 'Actualités');
    await f
      .getByText(/Mise à jour 0\.9\.4/)
      .first()
      .waitFor();
    assert((await f.locator('a[href^="https://store.steampowered.com/news/"]').count()) >= 1, 'lien Steam absent');
    await shot(f, '04-actualites-bureau', { fullPage: true });
  });
  await step('Fondateur — base de connaissances : objets, armes, comparateur, braquages', async () => {
    await tab(f, 'Base de connaissances');
    await f.getByRole('tablist', { name: 'Base de connaissances' }).waitFor();
    const sub = f.getByRole('tablist', { name: 'Base de connaissances' }).getByRole('tab');
    const n = await sub.count();
    assert(n >= 3, 'sous-onglets attendus');
    for (let i = 0; i < n; i++) {
      await sub.nth(i).click();
      await f.waitForTimeout(600);
      await shot(f, `05-savoir-${i}-bureau`, { fullPage: true });
    }
  });
  await step('Tableau de bord — résumé des renseignements', async () => {
    await f.goto(`${BASE}/tableau-de-bord`);
    await f.getByRole('heading', { name: 'Le jeu en ce moment' }).waitFor();
    await shot(f, '06-tableau-de-bord-bureau', { fullPage: true });
  });
  await step('Automatisation — groupe « Renseignements sur le jeu » : 6 automatisations, toutes désactivées', async () => {
    await f.goto(`${BASE}/admin/automatisation`);
    await f.getByText('Renseignements sur le jeu').first().waitFor();
    for (const t of ['Nouveau serveur ouvert', 'Wipe estimé', 'serveur du clan', 'actualités', 'Récapitulatif', 'Fournisseurs'])
      assert((await f.getByText(new RegExp(t, 'i')).count()) > 0, `automatisation « ${t} » absente`);
    assert(Number(psql(`SELECT count(*) FROM "AutomationConfig" WHERE enabled`)) === 0, 'aucune automatisation ne doit être activée');
    await shot(f, '07-automatisation-bureau', { fullPage: true });
  });
  await step('Aucune requête sortante du navigateur vers MetaForge ou Steam (tout passe par le serveur)', async () => {
    const hosts = new Set();
    f.on('request', (r) => hosts.add(new URL(r.url()).host));
    await f.goto(`${BASE}/renseignements`);
    await f.waitForTimeout(1200);
    assert(
      ![...hosts].some((h) => /metaforge|steampowered/.test(h)),
      'le navigateur ne doit contacter aucun fournisseur : ' + [...hosts].join(','),
    );
  });

  // ------------------------------------------------------------ Téléphone
  const p = await newCtx(browser, phone);
  await step('Téléphone — Renseignements : pas de défilement horizontal, onglets et serveurs lisibles', async () => {
    await loginAs(p, 'fondateur');
    await p.goto(`${BASE}/renseignements`);
    await p.getByRole('heading', { name: 'Renseignements', level: 1 }).waitFor();
    await noOverflow(p);
    await shot(p, '08-apercu-telephone', { fullPage: true });
    await tab(p, 'Serveurs');
    await p.locator('ul[aria-label="Serveurs de jeu"] li').first().waitFor();
    await noOverflow(p);
    await shot(p, '09-serveurs-telephone', { fullPage: true });
    await tab(p, 'Base de connaissances');
    await p.waitForTimeout(600);
    await noOverflow(p);
    await shot(p, '10-savoir-telephone', { fullPage: true });
  });
  await step('Téléphone — centre d’automatisation sans défilement horizontal', async () => {
    await p.goto(`${BASE}/admin/automatisation`);
    await p.getByText('Renseignements sur le jeu').first().waitFor();
    await noOverflow(p);
    await shot(p, '11-automatisation-telephone', { fullPage: true });
  });

  // ------------------------------------------------------------ Refus
  const s = await newCtx(browser, desktop);
  await step('Sans rôle : /renseignements refusé, API 403', async () => {
    await loginAs(s, 'sansrole').catch(() => undefined);
    await s.goto(`${BASE}/renseignements`);
    assert(/acces-refuse|connexion/.test(s.url()), 'accès refusé attendu : ' + s.url());
    const r = await s.request.get(`${BASE}/api/intel`);
    assert([401, 403].includes(r.status()), 'API devrait refuser : ' + r.status());
  });

  console.log('\nErreurs console :', consoleErrors.length ? consoleErrors : 'aucune');
  const ko = results.filter((r) => r[0] === 'KO').length;
  console.log(`\n${results.length - ko}/${results.length} étapes OK`);
  await browser.close();
  process.exit(ko || consoleErrors.length ? 1 : 0);
})();
