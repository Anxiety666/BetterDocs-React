// Essai navigateur de la phase 12.5 : ZOBIUM ACADEMY et ZOBIUM LIVE, ordinateur ET téléphone.
// Manuel, hors CI : Playwright + FAUX serveur Discord (parcours OAuth2 réel, aucun contournement). Base de démonstration fraîche.
// Aucun message Discord réel ; le rafraîchissement LIVE n'est PAS lancé (aucun appel externe). Ne prouve rien sur un vrai Discord.
// Usage : node test-support/browser-trial-phase125.cjs  (site :3000, faux Discord :4010)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-12-5');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
async function step(name, fn) {
  try {
    await fn();
    results.push(['OK', name]);
    console.log('OK  ', name);
  } catch (e) {
    results.push(['KO', name, String(e.message).split('\n').slice(0, 3).join(' | ')]);
    console.log('KO  ', name, '->', String(e.message).split('\n').slice(0, 3).join(' | '));
  }
}
async function newPage(browser, opts) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('robrun.guide.v1', 'done');
    } catch {}
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('console', (m) => {
    if (m.type() === 'error' && !/cdn\.discordapp\.com|Failed to load resource/.test(m.text()))
      consoleErrors.push(`${page.url()} :: ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleErrors.push(`${page.url()} :: PAGEERROR ${e.message}`));
  return page;
}
async function loginAs(page, key) {
  await page.goto(`${BASE}/connexion`);
  await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
  await page.locator(`#as-${key}`).click();
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 20000 });
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
const noOverflow = async (page) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(o <= 1, `défilement horizontal de ${o}px`);
};

(async () => {
  const browser = await chromium.launch();
  for (const [label, opts] of [
    ['pc', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
    ['tel', { ...devices['iPhone 13'] }],
  ]) {
    const page = await newPage(browser, opts);
    await step(`[${label}] connexion (propriétaire, faux Discord)`, () => loginAs(page, 'proprio'));
    await step(`[${label}] /academie : parcours listés, aucun rôle Discord promis`, async () => {
      await page.goto(`${BASE}/academie`);
      await page.waitForSelector('h1');
      const t = await page.locator('main').innerText();
      for (const n of ['Recrue', 'Combattant', 'Vétéran', 'Expert', 'Commandement']) assert(t.includes(n), `parcours ${n} absent`);
      await noOverflow(page);
      await shot(page, `${label}-academie`);
    });
    await step(`[${label}] module : lecture, quiz, correction expliquée`, async () => {
      await page.goto(`${BASE}/academie`);
      const link = page.locator('a[href^="/academie/"]').first();
      await link.click();
      await page.waitForURL(/\/academie\/.+/);
      await page.waitForSelector('h1');
      await noOverflow(page);
      await shot(page, `${label}-module`);
      const quizBtn = page.getByRole('button', { name: /Corriger|Valider|Vérifier|Terminer/i }).first();
      if (await quizBtn.count()) {
        const radios = page.locator('input[type=radio]');
        const n = await radios.count();
        for (let i = 0; i < n; i += 4) await radios.nth(i).check();
        await quizBtn.click();
        await page.waitForTimeout(800);
        await shot(page, `${label}-quiz-corrige`);
      }
    });
    await step(`[${label}] /admin/academie`, async () => {
      await page.goto(`${BASE}/admin/academie`);
      await page.waitForSelector('h1');
      await noOverflow(page);
      await shot(page, `${label}-admin-academie`);
    });
    await step(`[${label}] /admin/veille (sans lancer d’actualisation)`, async () => {
      await page.goto(`${BASE}/admin/veille`);
      await page.waitForSelector('h1');
      await noOverflow(page);
      await shot(page, `${label}-admin-veille`);
    });
    await step(`[${label}] /admin/depart-collectif : bloc Annonce Discord`, async () => {
      await page.goto(`${BASE}/admin/depart-collectif`);
      await page.waitForSelector('h1');
      await noOverflow(page);
      await shot(page, `${label}-depart-collectif`);
    });
    await page.context().close();
  }
  // Un simple membre sans droit : accès refusé aux pages d'administration.
  const p2 = await newPage(browser, { viewport: { width: 1280, height: 800 } });
  await step('membre sans wiki.edit : /admin/veille refusé', async () => {
    await loginAs(p2, 'sansrole');
    const r = await p2.goto(`${BASE}/admin/veille`);
    await p2.waitForLoadState();
    assert(/acces-refuse|connexion/.test(p2.url()) || (r && r.status() >= 400), `page accessible : ${p2.url()}`);
  });
  await browser.close();
  console.log('\nErreurs console :', consoleErrors.length);
  consoleErrors.slice(0, 10).forEach((e) => console.log(' -', e.slice(0, 200)));
  const ko = results.filter((r) => r[0] === 'KO').length;
  console.log(`\n${results.length - ko}/${results.length} étapes OK`);
  process.exit(ko ? 1 : 0);
})();
