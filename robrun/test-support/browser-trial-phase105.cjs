// Essai navigateur du correctif 10.5 : tout se règle depuis la carte d'automatisation (salon public, mode, confirmation unique à
// l'enregistrement, activation, test, retrait), sur ordinateur ET téléphone. Aucun Wipe, aucune écriture financière.
// Manuel, hors CI : Playwright + FAUX serveur Discord (parcours OAuth2 réel, aucun contournement). Base FRAÎCHE exigée.
// Ne prouve rien sur le comportement avec un vrai serveur Discord.
// Usage : node test-support/browser-trial-phase105.cjs  (site :3000, faux Discord :4010, DATABASE_URL de la base de démonstration)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { execSync } = require('node:child_process');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-10-5');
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
const NEVER = 'Membres qui n’ont jamais utilisé le site';
const RECRUITS = 'Suivi des recrues et évaluation';
const badResponses = [];
const openCard = async (page, label) => {
  const card = page.locator('details', { hasText: label }).first();
  if (!(await card.locator('select').count())) await page.getByText(label).first().click();
  await card.locator('select').first().waitFor();
  return card;
};
const toast = (page, re) => page.getByText(re).first().waitFor();
const watch = (page) =>
  page.on('response', (r) => {
    if (r.url().includes('/api/admin/') && r.status() >= 400) badResponses.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });

(async () => {
  const browser = await chromium.launch();
  const f = await newPage(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  watch(f);
  await loginAs(f, 'proprio');
  await f.goto(`${BASE}/admin/automatisation`);

  await step('Ordinateur — salon public, mode, activation : tout se règle sur la carte, aucune procédure à part', async () => {
    const card = await openCard(f, NEVER);
    const select = card.locator('select').first();
    const options = await select.locator('option').allInnerTexts();
    const target = options.find((o) => /annonces — attention : non réservé/.test(o));
    assert(target, 'salon public non proposé');
    await select.selectOption({ label: target });
    assert((await card.getByLabel('Mode de diffusion').count()) === 1, 'mode de diffusion absent de la carte (sans passer par « Avancé »)');
    await card.getByLabel('Activer cette automatisation').check();
    assert((await card.getByText('Empreinte').count()) === 0, 'plus de saisie d’empreinte');
    assert((await card.getByRole('button', { name: /Autoriser l’envoi complet/ }).count()) === 0, 'plus de bouton d’autorisation séparé');
    assert((await card.getByText('Envoi complet dans un salon non réservé').count()) === 0, 'plus de panneau de dérogation');
    await card.getByRole('button', { name: 'Enregistrer' }).click();
    const dialog = card.getByRole('alertdialog', { name: 'Confirmer l’envoi complet' });
    await dialog.waitFor();
    assert((await dialog.getByText(/informations du clan/).count()) > 0, 'avertissement de confidentialité absent');
    assert((await dialog.getByText(/#annonces/).count()) > 0, 'salon absent de la confirmation');
    await shot(f, '01-confirmation-bureau', { fullPage: true });
    await dialog.getByRole('button', { name: 'Confirmer et enregistrer' }).click();
    await toast(f, /envoi complet autorisé dans ce salon et automatisation activée/);
    assert(psql(`SELECT enabled FROM "AutomationConfig" WHERE key='members_never_logged'`) === 't', 'automatisation non activée');
    assert(
      Number(
        psql(
          `SELECT count(*) FROM "AutomationWaiver" WHERE "automationKey"='members_never_logged' AND status='ACTIVE' AND "expiresAt" IS NULL AND "confirmedBy"="proposedBy"`,
        ),
      ) === 1,
      'autorisation active attendue (un seul administrateur, sans échéance)',
    );
    assert(Number(psql(`SELECT count(*) FROM "AuditLog" WHERE action='automation.waiver_granted'`)) === 1, 'audit d’octroi absent');
  });

  await step('Ordinateur — carte relue : autorisation visible, test d’envoi fictif dans le salon public', async () => {
    await f.reload();
    const card = await openCard(f, NEVER);
    await card.getByText(/Envoi complet autorisé dans ce salon/).waitFor();
    await card.getByRole('button', { name: 'Envoyer un test' }).click();
    await toast(f, /Message de test envoyé/);
    assert(Number(psql(`SELECT count(*) FROM "AutomationRun" WHERE kind='TEST' AND status='SENT'`)) === 1, 'test non enregistré');
    await shot(f, '02-carte-autorisee-bureau', { fullPage: true });
  });

  await step('Ordinateur — mode anonymisé : enregistré sans confirmation ; l’autorisation est retirée automatiquement', async () => {
    const card = await openCard(f, NEVER);
    await card.getByLabel('Mode de diffusion').selectOption('anonymous');
    await card.getByRole('button', { name: 'Enregistrer' }).click();
    await toast(f, /Automatisation enregistrée et activée/);
    assert((await f.getByRole('alertdialog').count()) === 0, 'aucune confirmation attendue en mode anonymisé');
    assert(Number(psql(`SELECT count(*) FROM "AutomationWaiver" WHERE status='ACTIVE'`)) === 0, 'autorisation à retirer');
    assert(Number(psql(`SELECT count(*) FROM "AutomationWaiver" WHERE status='REVOKED'`)) === 1, 'révocation attendue');
    assert(psql(`SELECT enabled FROM "AutomationConfig" WHERE key='members_never_logged'`) === 't', 'doit rester activée');
  });

  await step('Ordinateur — désactiver puis réactiver depuis la même carte, sans autre manipulation', async () => {
    await f.reload();
    let card = await openCard(f, NEVER);
    await card.getByLabel('Activer cette automatisation').uncheck();
    await card.getByRole('button', { name: 'Enregistrer' }).click();
    await toast(f, /enregistrée \(désactivée\)/);
    assert(psql(`SELECT enabled FROM "AutomationConfig" WHERE key='members_never_logged'`) === 'f', 'désactivation attendue');
    await f.reload();
    card = await openCard(f, NEVER);
    await card.getByLabel('Activer cette automatisation').check();
    await card.getByRole('button', { name: 'Enregistrer' }).click();
    await toast(f, /Automatisation enregistrée et activée/);
    assert(psql(`SELECT enabled FROM "AutomationConfig" WHERE key='members_never_logged'`) === 't', 'réactivation attendue');
  });

  const p = await newPage(browser, { ...devices['iPhone 13'] });
  watch(p);
  await loginAs(p, 'proprio');
  await step('Téléphone — salon public : une seule confirmation, lisible, sans débordement', async () => {
    await p.goto(`${BASE}/admin/automatisation`);
    const card = await openCard(p, RECRUITS);
    const select = card.locator('select').first();
    const target = (await select.locator('option').allInnerTexts()).find((o) => /annonces — attention : non réservé/.test(o));
    assert(target, 'salon public non proposé');
    await select.selectOption({ label: target });
    await card.getByLabel('Activer cette automatisation').check();
    await card.getByRole('button', { name: 'Enregistrer' }).click();
    const dialog = card.getByRole('alertdialog', { name: 'Confirmer l’envoi complet' });
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Confirmer et enregistrer' }).scrollIntoViewIfNeeded();
    await noOverflow(p);
    await shot(p, '03-confirmation-telephone', { fullPage: true });
    await dialog.getByRole('button', { name: 'Confirmer et enregistrer' }).click();
    await toast(p, /envoi complet autorisé dans ce salon et automatisation activée/);
    assert(
      Number(psql(`SELECT count(*) FROM "AutomationWaiver" WHERE "automationKey"='recruits_followup' AND status='ACTIVE'`)) === 1,
      'autorisation active attendue',
    );
  });
  await step('Téléphone — carte relue, retrait de l’autorisation à tout moment', async () => {
    await p.reload();
    const card = await openCard(p, RECRUITS);
    await card.getByText(/Envoi complet autorisé dans ce salon/).waitFor();
    await noOverflow(p);
    await shot(p, '04-carte-autorisee-telephone', { fullPage: true });
    await card.getByRole('button', { name: 'Retirer l’autorisation' }).click();
    await toast(p, /Autorisation retirée/);
    assert(
      Number(psql(`SELECT count(*) FROM "AutomationWaiver" WHERE "automationKey"='recruits_followup' AND status='ACTIVE'`)) === 0,
      'révocation attendue',
    );
    assert(Number(psql(`SELECT count(*) FROM "AuditLog" WHERE action='automation.waiver_revoked'`)) === 2, 'audits de révocation attendus');
  });

  await step('Aucune réponse d’erreur (404, 409…) de l’API d’administration pendant tout le parcours', async () => {
    assert(badResponses.length === 0, badResponses.join(' | '));
  });

  console.log('\nErreurs console :', consoleErrors.length ? consoleErrors : 'aucune');
  const ko = results.filter((r) => r[0] === 'KO').length;
  console.log(`\n${results.length - ko}/${results.length} étapes OK`);
  await browser.close();
  process.exit(ko || consoleErrors.length ? 1 : 0);
})();
