// Essai navigateur de la phase 11 : centre d'automatisation refondu, rappels privés, parcours selon les rôles, ordinateur ET téléphone.
// Manuel, hors CI : Playwright + FAUX serveur Discord (parcours OAuth2 réel, aucun contournement). Base de démonstration FRAÎCHE exigée.
// AUCUN message privé n'est envoyé (le bot ne tourne pas : les rappels restent « en attente ») ; aucun Wipe, aucune écriture financière.
// Ne prouve rien sur le comportement avec un vrai serveur Discord.
// Usage : node test-support/browser-trial-phase111.cjs  (site :3000, faux Discord :4010, DATABASE_URL de la base de démonstration)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { execSync } = require('node:child_process');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-11');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];
const badResponses = [];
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
    results.push(['KO', name, String(e.message).split('\n').slice(0, 4).join(' | ')]);
    console.log('KO  ', name, '->', String(e.message).split('\n').slice(0, 4).join(' | '));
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
  page.on('response', (r) => {
    if (r.url().includes('/api/admin/') && r.status() >= 400) badResponses.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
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

// Membres jamais connectés (aucun identifiant réel) : 5 concernés, 1 robot, 1 déjà connecté, 1 arrivé hier.
const seed = () => {
  const mk = (n, extra = '') =>
    `INSERT INTO "User"(id,"discordId",username,"globalName","inGuild","roleIds","rolesVerifiedAt","joinedGuildAt","createdAt","updatedAt"${extra ? ',' + extra.split('=')[0] : ''})
     VALUES ('seed${n}','84000000000000${String(n).padStart(4, '0')}','recrue_${n}','Recrue ${n}',true,ARRAY[]::text[],now(),now() - interval '${n * 6} days',now() - interval '${n * 6} days',now()${extra ? ',' + extra.split('=')[1] : ''}) ON CONFLICT DO NOTHING;`;
  psql(
    [1, 2, 3, 4, 5].map((n) => mk(n)).join('\n') +
      mk(6, '"isBot"=true') +
      mk(7, '"firstLoginAt"=now()') +
      `INSERT INTO "User"(id,"discordId",username,"globalName","inGuild","roleIds","rolesVerifiedAt","joinedGuildAt","createdAt","updatedAt") VALUES ('seed8','840000000000000008','nouveau','Nouveau',true,ARRAY[]::text[],now(),now() - interval '1 day',now(),now()) ON CONFLICT DO NOTHING;`,
  );
};

(async () => {
  const browser = await chromium.launch();
  seed();
  const d = await newPage(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await loginAs(d, 'proprio');

  await step('Ordinateur — centre d’automatisation : tableau de bord, catégories, recherche, filtres', async () => {
    await d.goto(`${BASE}/admin/automatisation`);
    await d.getByRole('region', { name: 'Tableau de bord' }).waitFor();
    for (const t of [
      'Automatisations actives',
      'Désactivées',
      'Messages envoyés (7 j)',
      'Exécutions réussies (7 j)',
      'À traiter',
      'Bot',
      'Prochaines exécutions',
    ])
      assert((await d.getByText(t, { exact: false }).count()) > 0, `« ${t} » absent`);
    for (const c of ['Finances', 'Membres', 'Opérations', 'Serveurs ROB RUN', 'Communication', 'Surveillance technique'])
      assert((await d.getByRole('tab', { name: new RegExp(c) }).count()) === 1, `catégorie « ${c} » absente`);
    const all = await d.locator('article').count();
    assert(all >= 20, `cartes : ${all}`);
    await d.getByRole('tab', { name: /^Membres/ }).click();
    const members = await d.locator('article').count();
    assert(members >= 3 && members < all, `filtre catégorie : ${members}/${all}`);
    await d.getByRole('tab', { name: /Toutes les catégories/ }).click();
    await d.getByLabel('Rechercher').fill('jamais utilisé');
    assert((await d.locator('article').count()) === 1, 'recherche : une seule carte attendue');
    await d.getByLabel('Rechercher').fill('');
    await d.getByRole('button', { name: 'En erreur' }).click();
    assert((await d.locator('article').count()) === 0, 'aucune carte en erreur attendue sur base fraîche');
    await d.getByRole('button', { name: 'Toutes', exact: true }).click();
    await shot(d, 'automatisation-bureau');
  });

  await step('Ordinateur — carte : interrupteur, salon, dernière/prochaine exécution, actions ; réglages masqués par défaut', async () => {
    await d.getByLabel('Rechercher').fill('jamais utilisé');
    const card = d.locator('article').first();
    for (const b of ['Exécuter maintenant', 'Prévisualiser', 'Envoyer un test', 'Configurer', 'Historique'])
      assert((await card.getByRole('button', { name: b }).count()) === 1, `bouton « ${b} » absent`);
    for (const t of ['Salon Discord', 'Dernière exécution', 'Prochaine exécution', 'État'])
      assert((await card.getByText(t).count()) >= 1, `« ${t} »`);
    assert((await card.getByRole('switch').count()) === 1, 'interrupteur absent');
    assert((await card.locator('select').count()) === 0, 'réglages visibles par défaut');
    assert(
      await card.getByRole('button', { name: 'Exécuter maintenant' }).isDisabled(),
      '« Exécuter maintenant » doit être inactif sans salon',
    );
    assert(await card.getByRole('switch').isDisabled(), 'interrupteur inactif sans salon');
    await card.getByRole('button', { name: 'Configurer' }).click();
    await card.locator('select').first().waitFor();
    await card.getByRole('button', { name: 'Historique' }).click();
    await card.getByText('Aucune exécution enregistrée').waitFor();
    await shot(d, 'automatisation-carte-configuree');
    await card.getByRole('button', { name: 'Historique' }).click(); // referme l'historique
    await card.getByRole('button', { name: 'Configurer' }).click();
    assert((await card.locator('select').count()) === 0, 'réglages doivent se masquer');
  });

  await step('Ordinateur — interrupteur : salon enregistré (anonymisé) puis activation / désactivation immédiate', async () => {
    const card = d.locator('article').first();
    await card.getByRole('button', { name: 'Configurer' }).click();
    const select = card.locator('select').first();
    const target = (await select.locator('option').allInnerTexts()).find((o) => /annonces/.test(o));
    assert(target, 'salon non proposé');
    await select.selectOption({ label: target });
    await card.getByLabel('Mode de diffusion').selectOption('anonymous');
    await card.getByRole('button', { name: 'Enregistrer la configuration' }).click();
    await d
      .getByText(/enregistrée \(désactivée\)/)
      .first()
      .waitFor();
    await d.getByLabel('Rechercher').fill('jamais utilisé');
    const card2 = d.locator('article').first();
    await d.waitForTimeout(1500); // laisse React finir l'hydratation (serveur de développement)
    await card2.getByRole('switch').click();
    await d.getByText('Automatisation activée.').first().waitFor();
    assert(
      (await d.locator('article').first().getByRole('switch').getAttribute('aria-checked')) === 'true',
      'interrupteur doit être activé',
    );
    await d.waitForTimeout(1500);
    await d.locator('article').first().getByRole('switch').click();
    await d.getByText('Automatisation désactivée.').first().waitFor();
  });

  await step('Ordinateur — « Exécuter maintenant » : confirmation, résultat, historique « Manuelle » (aucun vrai MP)', async () => {
    const card = d.locator('article').first();
    await card.getByRole('button', { name: 'Exécuter maintenant' }).click();
    await card.getByRole('button', { name: 'Oui, exécuter maintenant' }).click();
    await card.getByTestId('run-result').waitFor();
    await card.getByRole('button', { name: 'Historique' }).click();
    const shown = await card
      .getByText('Manuelle')
      .first()
      .waitFor({ timeout: 6000 })
      .then(() => true)
      .catch(() => false);
    if (!shown) {
      console.log('  (historique vide au premier affichage : texte =', JSON.stringify((await card.innerText()).slice(-200)), ')');
      await card.getByRole('button', { name: 'Historique' }).click();
      await card.getByRole('button', { name: 'Historique' }).click();
      await card.getByText('Manuelle').first().waitFor();
    }
    assert((await card.getByRole('link', { name: /Rappels privés/ }).count()) === 1, 'lien vers les rappels privés absent');
  });

  await step(
    'Ordinateur — rappels privés : liste filtrée (robot, déjà connecté, arrivée récente exclus), aperçu, confirmation du nombre, mise en file',
    async () => {
      await d.goto(`${BASE}/admin/rappels`);
      await d.getByRole('heading', { name: 'Membres qui n’ont jamais utilisé le site' }).waitFor();
      const rows = d.locator('tbody tr');
      await rows.first().waitFor();
      const names = await rows.locator('td:nth-child(2)').allInnerTexts();
      assert(names.length >= 5, `au moins 5 membres concernés attendus, reçu ${names.length}`);
      const n = Math.min(names.length, 25);
      assert(!names.some((n) => /Nouveau|robot/i.test(n)), 'membre récent ou robot listé');
      for (const t of ['Pseudo', 'Rôle', 'Ancienneté', 'État'])
        assert((await d.getByRole('columnheader', { name: t }).count()) === 1, `colonne ${t}`);
      await d.getByRole('button', { name: 'Aperçu du message' }).click();
      const dialog = d.getByRole('dialog', { name: 'Aperçu du message privé' });
      await dialog.getByText('Connexion à l’espace membre').waitFor();
      for (const b of ['Se connecter', 'Conditions d’utilisation', 'Politique de confidentialité', 'Ne plus recevoir de rappels'])
        assert((await dialog.getByText(b).count()) === 1, `bouton « ${b} » absent de l’aperçu`);
      await shot(d, 'rappels-apercu');
      await dialog.getByRole('button', { name: 'Fermer' }).click();
      assert(await d.getByRole('button', { name: /Envoyer un rappel privé/ }).isDisabled(), 'envoi inactif sans sélection');
      await d.getByRole('button', { name: 'Tout sélectionner' }).click();
      await d.getByRole('button', { name: `Envoyer un rappel privé (${n})` }).click();
      await d
        .getByRole('dialog')
        .getByText(new RegExp(`Destinataires : ${n}`))
        .waitFor();
      await shot(d, 'rappels-confirmation');
      await d
        .getByRole('dialog')
        .getByRole('button', { name: `Envoyer à ${n} membres` })
        .click();
      await d
        .getByText(new RegExp(`${n} rappels mis en file`))
        .first()
        .waitFor();
      await d.getByText('En attente').first().waitFor();
      assert(psql(`SELECT count(*) FROM "ReminderDelivery" WHERE status='PENDING'`) === String(n), `${n} rappels en attente attendus`);
      assert(
        (await d.locator('tbody tr input[type=checkbox]:not(:disabled)').count()) === names.length - n,
        'membres en attente non re-sélectionnables',
      );
      await shot(d, 'rappels-bureau');
    },
  );

  await step(
    'Ordinateur — réglages des rappels : message personnalisé, aperçu, enregistrement ; envoi automatique désactivé par défaut',
    async () => {
      const auto = d.getByLabel(/Envoyer automatiquement les rappels/);
      assert(!(await auto.isChecked()), 'envoi automatique doit être désactivé par défaut');
      await d.getByLabel('Message personnalisé').fill('Bienvenue {pseudo} : connecte-toi pour que le clan puisse t’organiser.');
      await d.getByRole('button', { name: 'Aperçu avec ce texte' }).click();
      await d
        .getByRole('dialog')
        .getByText(/Bienvenue .* : connecte-toi/)
        .waitFor();
      await d.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click();
      await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
      await d.getByText('Réglages enregistrés.').first().waitFor();
      assert(psql(`SELECT "autoEnabled"::text FROM "ReminderSettings"`) === 'false', 'autoEnabled doit rester faux');
      await d.getByLabel('Message personnalisé').fill('Va sur https://exemple.test');
      await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
      await d
        .getByText(/ni mention ni lien/i)
        .first()
        .waitFor();
    },
  );

  const m = await newPage(browser, { ...devices['iPhone 13'], deviceScaleFactor: 2 });
  await loginAs(m, 'proprio');
  await step('Téléphone — centre d’automatisation : aucune barre horizontale, boutons accessibles', async () => {
    await m.goto(`${BASE}/admin/automatisation`);
    await m.getByRole('region', { name: 'Tableau de bord' }).waitFor();
    await noOverflow(m);
    await m.getByLabel('Rechercher').fill('jamais utilisé');
    const card = m.locator('article').first();
    await card.getByRole('button', { name: 'Exécuter maintenant' }).waitFor();
    const small = await card
      .locator('button, a.btn')
      .evaluateAll((els) =>
        els
          .filter((e) => e.getBoundingClientRect().height < 32)
          .map((e) => `${e.textContent?.trim() || e.getAttribute('aria-label')} (${Math.round(e.getBoundingClientRect().height)}px)`),
      );
    assert(small.length === 0, `${small.length} bouton(s) de moins de 32px de haut : ${small.join(', ')}`);
    await noOverflow(m);
    await shot(m, 'automatisation-telephone', { fullPage: false });
  });
  await step('Téléphone — rappels privés : tableau défilant dans son cadre, page sans barre horizontale', async () => {
    await m.goto(`${BASE}/admin/rappels`);
    await m.getByRole('heading', { name: 'Membres qui n’ont jamais utilisé le site' }).waitFor();
    await noOverflow(m);
    await shot(m, 'rappels-telephone');
  });

  // Audit de toutes les pages (ordinateur et téléphone) : pas de défilement horizontal, un titre, aucune erreur.
  const PAGES = [
    '/tableau-de-bord',
    '/membres',
    '/classement',
    '/finances',
    '/banque',
    '/annonces',
    '/operations',
    '/renseignements',
    '/aide',
    '/profil',
    '/admin',
    '/admin/permissions',
    '/admin/configuration',
    '/admin/bot',
    '/admin/audit',
    '/admin/confidentialite',
    '/admin/operations',
    '/admin/annonces',
  ];
  for (const [label, page] of [
    ['ordinateur', d],
    ['téléphone', m],
  ]) {
    await step(`Audit des pages (${label}) : titre unique, aucun défilement horizontal, aucune erreur serveur`, async () => {
      const bad = [];
      for (const p of PAGES) {
        const res = await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 45000 });
        if (!res || res.status() >= 400) {
          bad.push(`${p} → HTTP ${res?.status()}`);
          continue;
        }
        const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const h1 = await page.locator('h1').count();
        if (o > 1) bad.push(`${p} → défilement horizontal ${o}px`);
        if (h1 !== 1) bad.push(`${p} → ${h1} titre(s) h1`);
        if (label === 'ordinateur') await shot(page, `page-${p.replace(/\//g, '_').replace(/^_/, '') || 'accueil'}`);
      }
      assert(bad.length === 0, bad.join(' ; '));
    });
  }

  // Parcours selon les rôles : seuls les titulaires de reminders.manage voient et ouvrent les rappels privés.
  for (const [key, expectMenu] of [
    ['recrue', false],
    ['membre', false],
    ['admin', false],
    ['fondateur', true],
    ['capitaine', false],
  ]) {
    const r = await newPage(browser, { viewport: { width: 1280, height: 800 } });
    await loginAs(r, key);
    await step(`Rôle « ${key} » : aucun accès aux rappels privés (menu et page), aucune fuite de données`, async () => {
      await r.goto(`${BASE}/admin/rappels`, { timeout: 30000 });
      const seen = (await r.getByText('Membres qui n’ont jamais utilisé le site').count()) > 0;
      assert(seen === expectMenu, expectMenu ? 'page inaccessible malgré la permission' : 'page accessible sans la permission');
      const api = await r.request.get(`${BASE}/api/admin/reminders`);
      if (expectMenu) assert(api.status() === 200, `API : HTTP ${api.status()}`);
      else {
        assert([401, 403].includes(api.status()), `API : HTTP ${api.status()}`);
        assert(!(await api.text()).includes('Recrue 1'), 'données exposées');
      }
      await r.goto(`${BASE}/tableau-de-bord`).catch(() => null);
      assert((await r.getByRole('link', { name: /Rappels privés/ }).count()) === (expectMenu ? 1 : 0), 'menu incohérent');
    });
    await r.context().close();
  }

  // Tableau de bord par rôle : un administrateur sans droits financiers ne voit pas les chiffres du clan (non-régression).
  await step('Aucune erreur console, aucune réponse API d’administration en erreur inattendue', async () => {
    const real = badResponses.filter((r) => !/\/api\/admin\/reminders/.test(r));
    assert(consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
    assert(real.length === 0, real.slice(0, 3).join(' | '));
  });

  await browser.close();
  const ko = results.filter((r) => r[0] === 'KO');
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies`);
  if (ko.length) {
    console.log(ko.map((r) => `KO ${r[1]} -> ${r[2]}`).join('\n'));
    process.exit(1);
  }
})();
