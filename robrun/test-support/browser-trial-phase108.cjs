// Essai navigateur du correctif 10.8 : boutons distincts (Prévisualiser, Envoyer un test, Exécuter maintenant, Enregistrer) et
// exécution immédiate avec les vraies données, sur ordinateur ET téléphone. Aucun Wipe, aucune écriture financière.
// Manuel, hors CI : Playwright + FAUX serveur Discord (parcours OAuth2 réel, aucun contournement). Base FRAÎCHE exigée.
// Ne prouve rien sur le comportement avec un vrai serveur Discord.
// Usage : node test-support/browser-trial-phase108.cjs  (site :3000, faux Discord :4010, DATABASE_URL de la base de démonstration)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { execSync } = require('node:child_process');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-10-8');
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
    console.log(
      (e.stack || '')
        .split('\n')
        .filter((l) => /browser-trial/.test(l))
        .join(' ; '),
    );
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
const TECH = 'Alertes de déconnexion du bot';
const badResponses = [];
const openCard = async (page, label) => {
  const card = page.locator('details', { hasText: label }).first();
  if (!(await card.evaluate((el) => el.open))) await card.locator('summary').click();
  await card.locator('select').first().waitFor();
  return card;
};
const watch = (page) =>
  page.on('response', (r) => {
    if (r.url().includes('/api/admin/') && r.status() >= 400) badResponses.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
const pickPublic = async (card) => {
  const select = card.locator('select').first();
  const target = (await select.locator('option').allInnerTexts()).find((o) => /annonces/.test(o));
  assert(target, 'salon non proposé');
  await select.selectOption({ label: target });
};

(async () => {
  const browser = await chromium.launch();
  const f = await newPage(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  watch(f);
  await loginAs(f, 'proprio');
  await f.goto(`${BASE}/admin/automatisation`);

  await step(
    'Ordinateur — quatre boutons distincts avec leur rôle expliqué ; « Exécuter maintenant » inactif sans salon enregistré',
    async () => {
      const card = await openCard(f, NEVER);
      for (const name of ['Prévisualiser', 'Envoyer un test', 'Exécuter maintenant', 'Enregistrer'])
        assert((await card.getByRole('button', { name, exact: true }).count()) === 1, `bouton « ${name} » absent`);
      assert(await card.getByRole('button', { name: 'Exécuter maintenant' }).isDisabled(), 'doit être inactif sans salon enregistré');
      assert((await card.getByText('message réel, données réelles disponibles').count()) === 1, 'légende absente');
      assert((await card.getByText('message d’exemple, données fictives').count()) === 1, 'légende du test absente');
    },
  );

  await step('Ordinateur — salon + mode anonymisé enregistrés SANS activer la programmation', async () => {
    const card = await openCard(f, NEVER);
    await pickPublic(card);
    await card.getByLabel('Mode de diffusion').selectOption('anonymous');
    assert(await card.getByRole('button', { name: 'Exécuter maintenant' }).isDisabled(), 'inactif tant que non enregistré');
    await card.getByRole('button', { name: 'Enregistrer' }).click();
    await f
      .getByText(/enregistrée \(désactivée\)/)
      .first()
      .waitFor();
    assert(psql(`SELECT enabled FROM "AutomationConfig" WHERE key='members_never_logged'`) === 'f', 'doit rester désactivée');
  });

  await step(
    'Ordinateur — Exécuter maintenant : confirmation, envoi réel, résultat affiché, historique et audit, programmation intacte',
    async () => {
      await f.reload();
      const card = await openCard(f, NEVER);
      const scheduledBefore = Number(psql(`SELECT count(*) FROM "AutomationRun" WHERE kind='SCHEDULED'`));
      await card.getByRole('button', { name: 'Exécuter maintenant' }).click();
      const alert = card.getByRole('alert').filter({ hasText: 'Envoyer maintenant le message réel' });
      await alert.waitFor();
      assert((await f.locator('[data-testid="run-result"]').count()) === 0, 'rien ne doit partir avant la confirmation');
      await shot(f, '01-confirmation-bureau', { fullPage: true });
      await alert.getByRole('button', { name: 'Oui, exécuter maintenant' }).click();
      await card.locator('[data-testid="run-result"]').waitFor();
      const text = await card.locator('[data-testid="run-result"]').innerText();
      assert(/Message envoyé avec les données réelles/.test(text), `résultat inattendu : ${text}`);
      assert(
        Number(
          psql(`SELECT count(*) FROM "AutomationRun" WHERE kind='MANUAL' AND status='SENT' AND "automationKey"='members_never_logged'`),
        ) === 1,
        'exécution manuelle absente',
      );
      assert(
        psql(`SELECT enabled FROM "AutomationConfig" WHERE key='members_never_logged'`) === 'f',
        'la programmation ne doit pas changer',
      );
      assert(
        Number(psql(`SELECT count(*) FROM "AutomationRun" WHERE kind='SCHEDULED'`)) === scheduledBefore,
        'aucune exécution planifiée ne doit naître',
      );
      assert(
        Number(psql(`SELECT count(*) FROM "AuditLog" WHERE action='automation.run_manual' AND "actorDiscordId" IS NOT NULL`)) === 1,
        'audit nominatif attendu',
      );
      assert(Number(psql(`SELECT length(nonce) FROM "AutomationRun" WHERE kind='MANUAL'`)) <= 25, 'nonce trop long pour Discord');
      await shot(f, '02-resultat-bureau', { fullPage: true });
    },
  );

  await step('Ordinateur — l’historique de la carte indique l’exécution manuelle', async () => {
    await f.reload();
    await f.getByText('Manuelle').first().waitFor();
  });

  await step('Ordinateur — alerte liée à un événement réel : « Rien à signaler », aucun message inventé', async () => {
    // Configuration préparée en base (salon de la carte précédente, mode anonymisé, rôle Officier) : le but est l'affichage du résultat.
    psql(
      `INSERT INTO "AutomationConfig"(key, enabled, "channelId", "roleIds", delivery, "updatedAt") SELECT 'tech_bot', false, "channelId", ARRAY[(SELECT id FROM "DiscordRole" WHERE name='Officier')], 'anonymous', now() FROM "AutomationConfig" WHERE key='members_never_logged'`,
    );
    await f.reload();
    const card2 = await openCard(f, TECH);
    await card2.getByRole('button', { name: 'Exécuter maintenant' }).click();
    await card2.getByRole('button', { name: 'Oui, exécuter maintenant' }).click();
    await card2.locator('[data-testid="run-result"]').waitFor();
    const text = await card2.locator('[data-testid="run-result"]').innerText();
    assert(/Rien à signaler/.test(text), `résultat inattendu : ${text}`);
    assert(
      Number(psql(`SELECT count(*) FROM "AutomationRun" WHERE kind='MANUAL' AND status='SKIPPED' AND "automationKey"='tech_bot'`)) === 1,
      'exécution « rien à signaler » attendue',
    );
  });

  const p = await newPage(browser, { ...devices['iPhone 13'] });
  watch(p);
  await loginAs(p, 'proprio');
  await step('Téléphone — boutons empilés, lisibles, sans débordement ; exécution depuis le téléphone', async () => {
    await p.goto(`${BASE}/admin/automatisation`);
    await p.waitForLoadState('networkidle');
    const card = await openCard(p, NEVER);
    await p.waitForTimeout(800);
    await card.getByRole('button', { name: 'Exécuter maintenant' }).scrollIntoViewIfNeeded();
    await noOverflow(p);
    await shot(p, '03-boutons-telephone', { fullPage: true });
    const run = async () => {
      await card.getByRole('button', { name: 'Exécuter maintenant' }).click();
      await card.getByRole('button', { name: 'Oui, exécuter maintenant' }).scrollIntoViewIfNeeded();
      await noOverflow(p);
      await card.getByRole('button', { name: 'Oui, exécuter maintenant' }).click();
      await card.locator('[data-testid="run-result"]').waitFor();
      await p.waitForLoadState('networkidle'); // la liste se recharge après l'exécution
      await p.waitForTimeout(800);
    };
    await run();
    // Fenêtre anti-doublon (30 s) : une exécution manuelle consécutive est refusée proprement, sans second message.
    await run();
    const text = await card.locator('[data-testid="run-result"]').innerText();
    assert(/vient d’être lancée/.test(text), `refus anti-doublon attendu : ${text}`);
    assert(
      Number(psql(`SELECT count(*) FROM "AutomationRun" WHERE kind='MANUAL' AND "automationKey"='members_never_logged'`)) >= 1,
      'au moins une exécution manuelle attendue',
    );
    await shot(p, '04-anti-doublon-telephone', { fullPage: true });
  });

  await step('Seules les réponses 409 attendues (anti-doublon) côté API d’administration', async () => {
    const unexpected = badResponses.filter((r) => !/^409 POST .*\/members_never_logged\/run$/.test(r));
    assert(unexpected.length === 0, unexpected.join(' | '));
  });

  console.log('\nErreurs console :', consoleErrors.length ? consoleErrors : 'aucune');
  const ko = results.filter((r) => r[0] === 'KO').length;
  console.log(`\n${results.length - ko}/${results.length} étapes OK`);
  await browser.close();
  process.exit(ko || consoleErrors.length ? 1 : 0);
})();
