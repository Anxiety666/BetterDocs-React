// Essai navigateur de la phase 10.4 : menu complet (ordinateur et téléphone), défilement du menu mobile, centre d'administration,
// autorisation d'envoi complet par UN administrateur principal (aperçu, un clic, révocation). Aucun Wipe, aucune écriture financière.
// Manuel, hors CI : Playwright + FAUX serveur Discord (parcours OAuth2 réel, aucun contournement). Base FRAÎCHE exigée.
// Ne prouve rien sur le comportement avec un vrai serveur Discord.
// Usage : node test-support/browser-trial-phase104.cjs  (site :3000, faux Discord :4010, DATABASE_URL de la base de démonstration)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { execSync } = require('node:child_process');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-10-4');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];
const psql = (sql) => execSync(`psql "${process.env.DATABASE_URL}" -At`, { input: sql, encoding: 'utf8' }).trim();
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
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
async function newPage(browser, opts) {
  const ctx = await browser.newContext(opts);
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
const WANTED = ['Renseignements', 'Aide et guide', 'Automatisations', 'Centre d’administration', 'Journal d’audit', 'Bot Discord'];

(async () => {
  const browser = await chromium.launch();
  const f = await newPage(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  await step('Ordinateur — le menu contient toutes les pages autorisées (Renseignements, Automatisations, Aide…)', async () => {
    await loginAs(f, 'proprio');
    await f.goto(`${BASE}/admin`);
    const nav = f.locator('aside nav');
    for (const label of WANTED) assert((await nav.getByRole('link', { name: label }).count()) > 0, `lien « ${label} » absent du menu`);
    await shot(f, '01-menu-bureau', { fullPage: false });
  });
  await step('Ordinateur — le centre d’administration propose les automatisations et le Wipe', async () => {
    const main = f.locator('main');
    assert((await main.getByRole('link', { name: /Automatisations/ }).count()) > 0, 'carte Automatisations absente');
    assert((await main.getByRole('link', { name: /Wipe/ }).count()) > 0, 'carte Wipe absente');
    await shot(f, '02-admin-bureau', { fullPage: true });
  });

  await step('Ordinateur — autorisation d’envoi complet : aperçu visible, UN clic, sans empreinte ni second administrateur', async () => {
    await f.goto(`${BASE}/admin/automatisation`);
    await f.getByText('Bilan financier quotidien').first().click();
    const card = f.locator('details', { hasText: 'Bilan financier quotidien' }).first();
    const select = card.locator('select').first();
    const options = await select.locator('option').allInnerTexts();
    const target = options.find((o) => /attention : non réservé/.test(o));
    assert(target, 'aucun salon non réservé proposé');
    await select.selectOption({ label: target });
    await card.getByRole('button', { name: 'Enregistrer' }).click();
    await f.getByText('Automatisation enregistrée').waitFor();
    await f.reload();
    await f.getByText('Bilan financier quotidien').first().click();
    const c2 = f.locator('details', { hasText: 'Bilan financier quotidien' }).first();
    await c2.getByText('Avertissements sur ce salon').waitFor();
    await c2.getByText('Envoi complet dans un salon non réservé').waitFor();
    assert((await c2.getByText(/informations confidentielles/).count()) > 0, 'avertissement de confidentialité absent');
    assert((await c2.getByLabel('Empreinte à recopier').count()) === 0, 'plus de saisie d’empreinte');
    await shot(f, '03-autorisation-bureau', { fullPage: true });
    const grant = c2.getByRole('button', { name: 'Autoriser l’envoi complet' });
    await grant.waitFor();
    await f.waitForFunction(() => !document.querySelector('button[disabled]:not([aria-hidden])') || true);
    await grant.click();
    await f.getByText('Envoi complet autorisé dans ce salon.').waitFor();
    assert(
      Number(
        psql(`SELECT count(*) FROM "AutomationWaiver" WHERE status='ACTIVE' AND "expiresAt" IS NULL AND "confirmedBy"="proposedBy"`),
      ) === 1,
      'autorisation active attendue',
    );
    assert(Number(psql(`SELECT count(*) FROM "AuditLog" WHERE action='automation.waiver_granted'`)) === 1, 'audit absent');
  });
  await step('Ordinateur — révocation à tout moment', async () => {
    await f.reload();
    await f.getByText('Bilan financier quotidien').first().click();
    const c = f.locator('details', { hasText: 'Bilan financier quotidien' }).first();
    await c.getByText(/sans échéance/).waitFor();
    await shot(f, '04-autorisation-active-bureau', { fullPage: true });
    await c.getByRole('button', { name: 'Révoquer l’autorisation' }).click();
    await f.getByText('Autorisation révoquée.').waitFor();
    assert(Number(psql(`SELECT count(*) FROM "AutomationWaiver" WHERE status='REVOKED'`)) === 1, 'révocation attendue');
    assert(Number(psql(`SELECT count(*) FROM "AuditLog" WHERE action='automation.waiver_revoked'`)) === 1, 'audit de révocation absent');
  });

  // ------------------------------------------------------------ Téléphone
  const p = await newPage(browser, { ...devices['iPhone 13'] });
  await step('Téléphone — menu : toutes les pages atteignables, le panneau défile jusqu’à la dernière entrée', async () => {
    await loginAs(p, 'proprio');
    await p.goto(`${BASE}/admin`);
    await p.locator('header summary').click();
    const panel = p.locator('header details > div');
    await panel.waitFor();
    const m = await panel.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, oy: getComputedStyle(el).overflowY }));
    assert(m.oy === 'auto' || m.oy === 'scroll', `le panneau doit défiler (overflow-y=${m.oy})`);
    await shot(p, '05-menu-telephone-ouvert');
    for (const label of WANTED) {
      const link = panel.getByRole('link', { name: label }).first();
      assert((await link.count()) > 0, `lien « ${label} » absent du menu mobile`);
    }
    const last = panel.getByRole('button', { name: /Déconnexion/ });
    await last.scrollIntoViewIfNeeded();
    const box = await last.boundingBox();
    const vh = p.viewportSize().height;
    assert(
      box && box.y >= 0 && box.y + box.height <= vh + 1,
      `Déconnexion hors écran (y=${box && box.y}, vh=${vh}, contenu=${m.sh}/${m.ch})`,
    );
    await shot(p, '06-menu-telephone-bas');
  });
  await step('Téléphone — atteindre le centre d’automatisation depuis le menu, sans défilement horizontal', async () => {
    const panel = p.locator('header details > div');
    await panel.getByRole('link', { name: 'Automatisations' }).click();
    await p.waitForURL(/\/admin\/automatisation/);
    await p.getByRole('heading', { name: /Centre d’automatisation/, level: 1 }).waitFor();
    await noOverflow(p);
    await shot(p, '07-automatisation-telephone', { fullPage: true });
  });
  await step('Téléphone — autorisation : panneau lisible, sans débordement', async () => {
    await p.getByText('Bilan financier quotidien').first().click();
    const c = p.locator('details', { hasText: 'Bilan financier quotidien' }).first();
    await c.getByText('Envoi complet dans un salon non réservé').waitFor();
    await noOverflow(p);
    await shot(p, '08-autorisation-telephone', { fullPage: true });
  });
  await step('Téléphone — Renseignements atteignable depuis le menu', async () => {
    await p.goto(`${BASE}/admin`);
    await p.locator('header summary').click();
    await p.locator('header details > div').getByRole('link', { name: 'Renseignements' }).click();
    await p.waitForURL(/\/renseignements/);
    await noOverflow(p);
  });

  console.log('\nErreurs console :', consoleErrors.length ? consoleErrors : 'aucune');
  const ko = results.filter((r) => r[0] === 'KO').length;
  console.log(`\n${results.length - ko}/${results.length} étapes OK`);
  await browser.close();
  process.exit(ko || consoleErrors.length ? 1 : 0);
})();
