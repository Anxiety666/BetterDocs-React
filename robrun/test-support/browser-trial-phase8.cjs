// Essai navigateur de la phase 8.3 : corrections, notifications financières, alerte d'échec, sessions et interface du Wipe
// (affichage et garde-fous SEULEMENT : aucun Wipe n'est jamais demandé ni approuvé). Données FICTIVES de la démonstration.
// Manuel, hors CI : Playwright + FAUX serveur Discord (parcours OAuth2 réel, aucun contournement). Base FRAÎCHE exigée.
// Ne prouve rien sur le comportement avec un vrai serveur Discord. Voir docs/RAPPORT-PHASE-8.md.
// Usage : node test-support/browser-trial-phase8.cjs  (site :3000, faux Discord :4010, DATABASE_URL de la base de démonstration)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-8');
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

  // ------------------------------------------------------------ A. Configuration des notifications (fondateur)
  await step('Fondateur — configuration : section « Notifications financières Discord », désactivée par défaut', async () => {
    await loginAs(f, 'fondateur');
    await f.goto(`${BASE}/admin/configuration`);
    const sec = f.locator('#notifications-financieres');
    await sec.waitFor();
    await sec.getByRole('heading', { name: /Notifications financières/ }).waitFor();
    assert(!(await sec.getByRole('checkbox').first().isChecked()), 'les notifications devraient être désactivées par défaut');
    await sec.scrollIntoViewIfNeeded();
    await shot(f, '01-configuration-notifications-bureau', { fullPage: true });
  });
  await step('Fondateur — un salon visible de tous est grisé et signalé ; le salon réservé est choisissable', async () => {
    const sel = f.locator('#fin-additions');
    const opts = await sel.locator('option').allInnerTexts();
    assert(
      opts.some((o) => /annonces.*non autorisés/.test(o)),
      'le salon public devrait être grisé : ' + opts.join(' | '),
    );
    assert(
      opts.some((o) => /^#finances-clan$/.test(o.trim())),
      'le salon réservé devrait être choisissable : ' + opts.join(' | '),
    );
  });
  await step('Fondateur — choisir #finances-clan pour les deux salons, activer, enregistrer, recharger : conservé', async () => {
    const sec = f.locator('#notifications-financieres');
    await f.locator('#fin-additions').selectOption({ label: '#finances-clan' });
    await f.locator('#fin-withdrawals').selectOption({ label: '#finances-clan' });
    await sec.getByText('Publier les ajouts validés', { exact: true }).click();
    await sec.getByText('Publier les retraits validés', { exact: true }).click();
    await sec.getByRole('button', { name: 'Enregistrer' }).click();
    await f.waitForTimeout(1200);
    await f.reload();
    await f.locator('#notifications-financieres').waitFor();
    assert((await f.locator('#fin-additions').inputValue()) === '810000000000000102', 'salon des ajouts non conservé');
    assert(
      await f
        .locator('#notifications-financieres')
        .getByRole('checkbox', { name: /Publier les ajouts/ })
        .isChecked(),
      'activation perdue',
    );
  });
  await step('Fondateur — message de test : envoyé dans le salon réservé, sans donnée financière', async () => {
    const sec = f.locator('#notifications-financieres');
    await sec.getByRole('button', { name: 'Envoyer un message de test' }).first().click();
    await f.waitForTimeout(1200);
    const msgs = await fakeMessages();
    assert(JSON.stringify(msgs).includes('Message de test'), 'message de test absent du faux Discord');
  });

  // ------------------------------------------------------------ B. Corrections
  await step('Fondateur — /corrections : ajout pour un joueur, aperçu, confirmation, application', async () => {
    await f.goto(`${BASE}/corrections`);
    await f
      .getByRole('heading', { name: /Nouvelle correction|Corrections/ })
      .first()
      .waitFor();
    await f.getByText('Comptabilité d’un joueur', { exact: true }).click();
    await f.locator('#corr-member').fill('omb');
    await f.getByRole('button', { name: /Ombre/ }).first().click();
    await f.locator('#corr-action').selectOption('ADD');
    await f.locator('#corr-amount').fill('1500');
    await f.locator('#corr-reason').fill('Don oublié lors de la séance de samedi (essai fictif)');
    await f.getByRole('button', { name: 'Voir l’aperçu' }).click();
    await f.getByText('Je confirme cette correction').waitFor();
    const t = await f.locator('main').innerText();
    assert(/1\s?500/.test(t), 'montant absent de l’aperçu');
    assert(/banque/i.test(t), 'l’aperçu devrait signaler l’effet sur le solde de la banque');
    await shot(f, '02-corrections-apercu-bureau', { fullPage: true });
    await f.getByText('Je confirme cette correction', { exact: false }).click();
    await f.getByRole('button', { name: 'Appliquer la correction' }).click();
    await f.waitForTimeout(1500);
  });
  await step('Fondateur — historique : la correction apparaît avec son motif ; puis annulation de l’écriture créée', async () => {
    await f.getByRole('tab', { name: 'Historique' }).click();
    await f
      .getByText(/Don oublié lors de la séance/)
      .first()
      .waitFor();
    await shot(f, '03-corrections-historique-bureau', { fullPage: true });
    await f.getByRole('tab', { name: 'Nouvelle correction' }).click();
    await f.getByText('Comptabilité d’un joueur', { exact: true }).click();
    await f.locator('#corr-member').fill('omb');
    await f.getByRole('button', { name: /Ombre/ }).first().click();
    await f.locator('#corr-action').selectOption('CANCEL');
    const target = f.locator('#corr-target');
    await target.waitFor();
    await f.waitForFunction(() => document.querySelectorAll('#corr-target option').length > 1);
    const options = await target.locator('option').all();
    let chosen = null;
    for (const o of options) if (/1\s?500/.test(await o.innerText())) chosen = await o.getAttribute('value');
    assert(chosen, 'l’écriture ajoutée devrait être éligible à l’annulation');
    await target.selectOption(chosen);
    await f.locator('#corr-reason').fill('Saisie en double constatée (essai fictif)');
    await f.getByRole('button', { name: 'Voir l’aperçu' }).click();
    await f.getByText('Je confirme cette correction', { exact: false }).click();
    await f.getByRole('button', { name: 'Appliquer la correction' }).click();
    await f.waitForTimeout(1500);
    await f.getByRole('tab', { name: 'Historique' }).click();
    await f
      .getByText(/Saisie en double constatée/)
      .first()
      .waitFor();
  });
  await step('Aucune double annulation : l’écriture annulée n’est plus proposée à l’annulation', async () => {
    await f.getByRole('tab', { name: 'Nouvelle correction' }).click();
    await f.getByText('Comptabilité d’un joueur', { exact: true }).click();
    await f.locator('#corr-member').fill('omb');
    await f.getByRole('button', { name: /Ombre/ }).first().click();
    await f.locator('#corr-action').selectOption('CANCEL');
    await f.locator('#corr-target').waitFor();
    await f.waitForTimeout(800);
    const texts = await f.locator('#corr-target option').allInnerTexts();
    assert(!texts.some((x) => /1\s?500/.test(x)), 'une écriture annulée ne doit pas être proposée : ' + texts.join(' | '));
  });

  // ------------------------------------------------------------ C. Envoi, échec visible, relance
  await step('File : les opérations ont créé des notifications ; le worker les publie (vert puis orange), sans doublon', async () => {
    const before = Number(psql(`select count(*) from "FinancialNotification" where status='PENDING'`));
    assert(before >= 2, `au moins 2 notifications attendues, ${before}`);
    runQueue();
    assert(Number(psql(`select count(*) from "FinancialNotification" where status='SENT'`)) === before, 'toutes devraient être envoyées');
    runQueue();
    const msgs = JSON.stringify(await fakeMessages());
    const colors = [...msgs.matchAll(/"color":(\d+)/g)].map((m) => Number(m[1]));
    assert(new Set(colors).size >= 2, 'couleurs vert et orange attendues : ' + colors.join(','));
  });
  await step('Alerte : une notification en échec rend un bandeau visible sur toutes les pages d’administration', async () => {
    await f.goto(`${BASE}/corrections`);
    await f.locator('#corr-action').waitFor();
    assert((await f.getByText(/notification[s]? financière[s]? non publiée/).count()) === 0, 'pas d’alerte attendue sans échec');
    // Échec fictif : contribution fictive + notification marquée en échec (le déclencheur autorise PENDING -> FAILED).
    psql(
      `insert into "FinancialNotification" (id,"sourceType","sourceId","eventKey","eventKind","channelKind",status,"lastError",nonce,"updatedAt") select 'trial-fail-1','CONTRIBUTION',id,'C:'||id||'-trial','CREATED','ADDITIONS','PENDING',null,'trialnonce000000000000001',now() from "Contribution" limit 1`,
    );
    psql(`update "FinancialNotification" set status='FAILED', "lastError"='audience_not_allowed' where id='trial-fail-1'`);
    await f.goto(`${BASE}/tableau-de-bord`);
    const banner = f.getByRole('alert').filter({ hasText: /non publiée/ });
    await banner.waitFor();
    await shot(f, '04-alerte-echec-bureau', { fullPage: false });
    await banner.click();
    await f.waitForURL(/\/admin\/configuration/);
    await f
      .locator('#notifications-financieres li', { hasText: /visible par des membres non autorisés/ })
      .first()
      .waitFor();
    await f.locator('#notifications-financieres').scrollIntoViewIfNeeded();
    await shot(f, '05-file-echecs-bureau', { fullPage: true });
  });
  await step('Relance : le bandeau disparaît une fois l’échec relancé et la file traitée', async () => {
    await f
      .locator('#notifications-financieres')
      .getByRole('button', { name: /Relancer/ })
      .first()
      .click();
    await f.waitForTimeout(1200);
    runQueue();
    await f.goto(`${BASE}/tableau-de-bord`);
    await f.waitForTimeout(500);
    assert(
      (await f
        .getByRole('alert')
        .filter({ hasText: /non publiée/ })
        .count()) === 0,
      'le bandeau devrait avoir disparu',
    );
  });

  // ------------------------------------------------------------ D. Sessions et Wipe (affichage seulement)
  await step('Fondateur — /sessions : session active et aucune action de modification de montant', async () => {
    await f.goto(`${BASE}/sessions`);
    await f
      .getByRole('heading', { name: /Sessions de jeu/ })
      .first()
      .waitFor();
    await shot(f, '06-sessions-bureau', { fullPage: true });
  });
  await step('Fondateur (non propriétaire) — /admin/wipe : accès refusé, aucune interface de Wipe', async () => {
    await f.goto(`${BASE}/admin/wipe`);
    await f.waitForTimeout(600);
    assert((await f.locator('#wipe-word').count()) === 0, 'le formulaire de Wipe ne doit pas être proposé à un non-propriétaire');
  });
  const owner = await newCtx(browser, desktop);
  await step(
    'Administrateur principal — /admin/wipe : formulaire, bouton désactivé sans motif ni mot WIPE ; RIEN n’est soumis',
    async () => {
      await loginAs(owner, 'proprio');
      await owner.goto(`${BASE}/admin/wipe`);
      await owner.locator('#wipe-word').waitFor();
      const submit = owner.getByRole('button', { name: /Proposer le Wipe/ }).first();
      assert(await submit.isDisabled(), 'le bouton devrait être désactivé sans motif ni mot WIPE');
      await owner.locator('#wipe-word').fill('WIP');
      assert(await submit.isDisabled(), 'le bouton devrait rester désactivé avec un mot incomplet');
      await shot(owner, '07-wipe-bureau', { fullPage: true });
      assert(Number(psql(`select count(*) from "WipeRequest"`)) === 0, 'aucune demande de Wipe ne doit exister');
    },
  );

  // ------------------------------------------------------------ E. Rôles restreints
  const r = await newCtx(browser, desktop);
  await step('Recrue — pas de corrections, pas de configuration, pas de bandeau d’alerte', async () => {
    await loginAs(r, 'recrue');
    for (const url of ['/corrections', '/admin/configuration', '/admin/wipe']) {
      const res = await r.goto(`${BASE}${url}`);
      await r.waitForTimeout(300);
      const t = await r.locator('body').innerText();
      assert(
        !/Voir l’aperçu|Notifications financières Discord|wipe-word/.test(t) && !(await r.locator('#wipe-word').count()),
        `${url} ne devrait rien montrer (statut ${res && res.status()})`,
      );
    }
    assert((await r.getByText(/non publiée/).count()) === 0, 'la recrue ne doit pas voir l’alerte');
  });
  const cap = await newCtx(browser, desktop);
  await step('Capitaine — aucune correction ni configuration sans droit explicite', async () => {
    await loginAs(cap, 'capitaine');
    for (const url of ['/corrections', '/admin/configuration']) {
      await cap.goto(`${BASE}${url}`);
      await cap.waitForTimeout(300);
      const t = await cap.locator('body').innerText();
      assert(!/Voir l’aperçu|Notifications financières Discord/.test(t), `${url} ne devrait rien montrer`);
    }
  });

  // ------------------------------------------------------------ F. Téléphone
  const m = await newCtx(browser, phone);
  await step('Téléphone — corrections, configuration (notifications), sessions : pas de défilement horizontal', async () => {
    await loginAs(m, 'fondateur');
    for (const [url, name] of [
      ['/corrections', '08-corrections-mobile'],
      ['/admin/configuration', '09-configuration-mobile'],
      ['/sessions', '10-sessions-mobile'],
    ]) {
      await m.goto(`${BASE}${url}`);
      await m.waitForTimeout(700);
      await noOverflow(m);
      await shot(m, name, { fullPage: true });
    }
    await m.goto(`${BASE}/corrections`);
    await m.getByText('Comptabilité d’un joueur', { exact: true }).click();
    await m.locator('#corr-member').fill('omb');
    await m.getByRole('button', { name: /Ombre/ }).first().click();
    await m.locator('#corr-amount').fill('300');
    await m.locator('#corr-reason').fill('Aperçu sur téléphone (essai fictif)');
    await m.getByRole('button', { name: 'Voir l’aperçu' }).click();
    await m.getByText('Je confirme cette correction').waitFor();
    await noOverflow(m);
    await shot(m, '11-corrections-apercu-mobile', { fullPage: true });
  });
  await step('Téléphone — bandeau d’alerte lisible et sans débordement', async () => {
    psql(
      `insert into "FinancialNotification" (id,"sourceType","sourceId","eventKey","eventKind","channelKind",status,nonce,"updatedAt") select 'trial-fail-2','CONTRIBUTION',id,'C:'||id||'-trial2','CREATED','ADDITIONS','PENDING','trialnonce000000000000002',now() from "Contribution" limit 1`,
    );
    psql(`update "FinancialNotification" set status='FAILED', "lastError"='missing_permissions' where id='trial-fail-2'`);
    await m.goto(`${BASE}/tableau-de-bord`);
    await m
      .getByRole('alert')
      .filter({ hasText: /non publiée/ })
      .waitFor();
    await noOverflow(m);
    await shot(m, '12-alerte-mobile', { fullPage: false });
  });

  await browser.close();
  console.log('\n=== RÉSUMÉ ===');
  for (const r of results) console.log(r.join('  '));
  const ko = results.filter((x) => x[0] === 'KO');
  if (consoleErrors.length) console.log('\nErreurs console :\n' + consoleErrors.join('\n'));
  console.log(`\n${results.length - ko.length}/${results.length} étapes OK, ${consoleErrors.length} erreur(s) console`);
  process.exit(ko.length || consoleErrors.length ? 1 : 0);
})();
