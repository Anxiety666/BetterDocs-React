// Essai navigateur de la phase 3.1 (rôle réel « Recrue », lecture seule) — manuel, hors CI : Playwright + faux serveur Discord.
// Parcours réel OAuth2 (aucun contournement). Voir docs/RAPPORT-PHASE-3.1.md.
// Préparation : base FRAÎCHE + `psql -f` du script de départ qui attribue à « Recrue » deux permissions incompatibles
// (contributions.create, contributions.history.view) pour éprouver le signalement et le retrait avec confirmation.
// Usage : node test-support/browser-trial-phase3-1.cjs  (site sur http://localhost:3000)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-3-1');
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
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function newCtx(browser, opts) {
  const ctx = await browser.newContext(opts);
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
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|acces-refuse)/, { timeout: 15000 });
}
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
const noOverflow = async (page) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(o <= 1, `défilement horizontal de ${o}px`);
};
const ficheReady = async (page) => {
  await page.getByRole('heading', { name: 'Finances du joueur' }).waitFor();
  await page
    .locator('dialog')
    .getByText(/Argent rapporté/)
    .first()
    .waitFor();
  await page.waitForTimeout(300);
};
const internalId = (page, q) =>
  page.evaluate(
    async (q) => (await (await fetch(`/api/members?status=all&q=${q}`, { credentials: 'same-origin' })).json()).members[0].id,
    q,
  );
const post = (page, id, kind = 'EXPENSE') =>
  page.evaluate(
    async ([id, csrf, kind]) => {
      const res = await fetch(`/api/contributions/members/${id}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({
          kind,
          amount: '1',
          contributedAt: new Date(Date.now() - 60000).toISOString(),
          idempotencyKey: 'trial-recrue-' + kind.toLowerCase() + '-0123456789',
        }),
      });
      return [res.status, (await res.json()).erreur];
    },
    [id, page.csrf, kind],
  );
const openFiche = async (page, name) => {
  await page.goto(`${BASE}/membres`);
  await page.getByRole('searchbox').fill(name);
  await page.waitForTimeout(700);
  await page
    .getByRole('button', { name: new RegExp(`Ouvrir la fiche de ${name}`) })
    .first()
    .click();
  await page.getByText('Fiche du membre').waitFor();
};
const ADD = /Ajouter de l.argent/;

(async () => {
  const browser = await chromium.launch();
  const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
  const f = await newCtx(browser, desktop);
  const panel = () => f.locator('section[aria-labelledby=finroles-titre]');

  // ======================= Avant application : la Recrue n'a aucun droit =======================
  const r0 = await newCtx(browser, desktop);
  await step('Recrue (identifiant réel) avant application : accès refusé, aucun privilège automatique', async () => {
    await loginAs(r0, 'recrue');
    assert(/acces-refuse/.test(r0.url()), `URL : ${r0.url()}`);
  });

  // ======================= Panneau du fondateur : trois rôles =======================
  await step(
    'Fondateur : le panneau affiche les TROIS rôles réels, leur statut et leurs permissions ; incompatibilités signalées',
    async () => {
      await loginAs(f, 'fondateur');
      await f.goto(`${BASE}/admin/permissions`);
      await f.getByRole('heading', { name: /Rôles financiers/ }).waitFor();
      await panel().getByTestId('recruit-role').waitFor();
      const t = await panel().innerText();
      for (const id of ['1571924444367028272', '1571926147065847938', '1571926243769581578'])
        assert(t.includes(id), `identifiant ${id} absent`);
      assert(!/Absent du serveur/.test(t), 'un rôle est déclaré absent alors qu’il existe');
      const rec = await panel().getByTestId('recruit-role').innerText();
      assert(/lecture seule/i.test(rec), 'mention « lecture seule » absente');
      assert(/incompatibles avec la lecture seule/.test(rec), 'permissions incompatibles non signalées');
      assert(
        /Enregistrer de l.argent rapporté ou dépensé/.test(rec) && /Voir l.historique financier/.test(rec),
        'permissions incompatibles non nommées',
      );
      await panel().scrollIntoViewIfNeeded();
      await shot(f, '34-panneau-trois-roles-avant-desktop');
    },
  );
  await step('Sans retrait confirmé des permissions incompatibles : la Recrue n’est PAS modifiée ; les responsables, si', async () => {
    await panel().getByRole('button', { name: 'Appliquer les permissions financières' }).click();
    const dlg = panel().getByRole('alertdialog');
    await dlg.waitFor();
    const t = await dlg.innerText();
    assert(/Capitaine/.test(t) && /Officier/.test(t), 'récapitulatif responsables absent');
    assert(!/Recrue.*ajout/.test(t), 'la Recrue ne devrait pas figurer tant que le retrait n’est pas confirmé');
    await shot(f, '35-confirmation-responsables-desktop');
    await dlg.getByRole('button', { name: 'Confirmer l’application' }).click();
    await panel().getByText('Permissions financières ajoutées.').first().waitFor();
    const rec = await panel().getByTestId('recruit-role').innerText();
    assert(/À configurer/.test(rec) && /incompatibles/.test(rec), 'la Recrue devrait rester à configurer');
  });
  await step(
    'Retrait des permissions incompatibles confirmé : confirmation explicite, puis Recrue « À jour » (lecture seule) ; responsables inchangés',
    async () => {
      await panel().getByRole('checkbox').check();
      await panel().getByRole('button', { name: 'Appliquer les permissions financières' }).click();
      const dlg = panel().getByRole('alertdialog');
      await dlg.waitFor();
      const t = await dlg.innerText();
      assert(/Recrue/.test(t) && /retrait de/.test(t), `récapitulatif : ${t}`);
      await shot(f, '36-confirmation-recrue-retrait-desktop');
      await dlg.getByRole('button', { name: 'Confirmer l’application' }).click();
      await panel()
        .getByText('Permissions financières ajoutées.')
        .or(panel().getByText('Déjà à jour', { exact: false }))
        .first()
        .waitFor();
      await panel().getByText('À jour', { exact: true }).nth(2).waitFor(); // attend les trois badges
      assert((await panel().getByText('À jour', { exact: true }).count()) === 3, 'les trois rôles devraient être à jour');
      await panel().scrollIntoViewIfNeeded();
      await shot(f, '37-panneau-trois-roles-apres-desktop');
      const roles = (await f.evaluate(async () => await (await fetch('/api/admin/roles', { credentials: 'same-origin' })).json())).roles;
      const get = (id) =>
        roles
          .find((x) => x.id === id)
          .permissions.slice()
          .sort();
      assert(
        JSON.stringify(get('1571926243769581578')) ===
          JSON.stringify(['contributions.leaderboard.view', 'contributions.view', 'dashboard.view', 'members.view']),
        `permissions Recrue : ${get('1571926243769581578')}`,
      );
      assert(JSON.stringify(get('1571924444367028272')) === JSON.stringify(get('1571926147065847938')), 'Capitaine ≠ Officier');
      assert(get('1571924444367028272').includes('contributions.create'), 'Capitaine : écriture perdue');
    },
  );

  // ======================= Capitaine saisit des données (pour que la Recrue ait quelque chose à lire) =======================
  const cap = await newCtx(browser, desktop);
  await step('Données de démonstration saisies par un Capitaine (commentaire interne conservé côté responsables)', async () => {
    await loginAs(cap, 'capitaine');
    await cap.goto(`${BASE}/membres`);
    assert(cap.csrf, 'jeton CSRF non capturé');
    for (const [q, kind, amount, comment] of [
      ['recrue07', 'CONTRIBUTION', '9000', 'note-interne-responsable'],
      ['recrue07', 'EXPENSE', '3000', 'note-interne-depense'],
      ['recrue08', 'EXPENSE', '800', 'note-interne-8'],
    ]) {
      const id = await internalId(cap, q);
      const status = await cap.evaluate(
        async ([id, csrf, kind, amount, comment]) =>
          (
            await fetch(`/api/contributions/members/${id}`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
              body: JSON.stringify({
                kind,
                amount,
                comment,
                contributedAt: new Date(Date.now() - 3600000).toISOString(),
                idempotencyKey: `seed-${kind}-${amount}-0123456789`,
              }),
            })
          ).status,
        [id, cap.csrf, kind, amount, comment],
      );
      assert(status === 201, `saisie ${q}/${kind} : ${status}`);
    }
  });

  // ======================= La Recrue =======================
  const r = await newCtx(browser, desktop);
  await step(
    'Recrue : connexion possible après application ; pages autorisées seulement, aucun menu d’administration ni d’annonces/profil',
    async () => {
      await loginAs(r, 'recrue');
      assert(!/acces-refuse/.test(r.url()), `URL : ${r.url()}`);
      await r.goto(`${BASE}/tableau-de-bord`);
      const nav = await r.locator('nav').first().innerText();
      for (const want of [/Tableau de bord/, /Membres/, /Classement/, /Finances/]) assert(want.test(nav), `lien manquant ${want}`);
      for (const nope of [/Administration/, /Annonces/, /Mon profil/, /Permissions/, /Audit/])
        assert(!nope.test(nav), `lien interdit visible ${nope}`);
      await shot(r, '38-recrue-tableau-de-bord-desktop');
    },
  );
  await step('Recrue : classement de rentabilité consultable (tris et périodes)', async () => {
    await r.goto(`${BASE}/classement`);
    await r.getByRole('list', { name: 'Joueurs classés' }).waitFor();
    const t = await r.locator('main').innerText();
    assert(/recrue07|Recrue 07/i.test(t), 'joueur classé absent');
    await shot(r, '39-recrue-classement-desktop');
  });
  await step('Recrue : tableau « Finances du clan » consultable, avertissement « pas la caisse réelle »', async () => {
    await r.goto(`${BASE}/finances`);
    await r.getByRole('heading', { name: 'Meilleurs contributeurs' }).waitFor();
    const t = await r.locator('main').innerText();
    assert(/caisse/i.test(t), 'avertissement caisse absent');
    await shot(r, '40-recrue-finances-desktop');
  });
  await step('Recrue : fiche d’un joueur — 4 indicateurs, AUCUN bouton d’écriture, AUCUN historique ni commentaire interne', async () => {
    await openFiche(r, 'recrue07');
    await r.getByRole('heading', { name: 'Finances du joueur' }).waitFor();
    await r.locator('dialog dl[aria-label="Indicateurs financiers"]').waitFor();
    await r.waitForTimeout(400);
    const t = await r.locator('dialog').innerText();
    assert(
      /Argent rapporté/.test(t) && /Argent dépensé/.test(t) && /Bénéfice net/.test(t) && /Ratio de rentabilité/.test(t),
      'indicateurs absents',
    );
    assert(/9\s?000/.test(t) && /3\s?000/.test(t), `dernière contribution/dépense absentes : ${t.slice(0, 300)}`);
    assert(/détail des transactions n.est pas accessible/.test(t), 'mention « détail non accessible » absente');
    assert(!(await r.getByRole('button', { name: ADD }).count()), 'bouton d’écriture visible');
    assert(!/note-interne/.test(t), 'commentaire interne visible');
    assert(!(await r.getByRole('button', { name: /Corriger|Annuler/ }).count()), 'bouton de correction visible');
    await shot(r, '41-recrue-fiche-lecture-seule-desktop');
  });
  await step('Recrue : sa propre fiche — consultation, aucun bouton, même sur elle-même', async () => {
    await openFiche(r, 'Pousse');
    await r.getByRole('heading', { name: 'Finances du joueur' }).waitFor();
    await r.waitForTimeout(400);
    assert(!(await r.getByRole('button', { name: ADD }).count()), 'bouton d’écriture sur sa propre fiche');
  });
  await step(
    'Recrue : pages d’administration et d’annonces refusées ; écriture directe par l’API refusée (403) pour les deux catégories',
    async () => {
      for (const p of ['/admin/permissions', '/admin', '/annonces', '/profil']) {
        await r.goto(`${BASE}${p}`);
        assert(/acces-refuse|tableau-de-bord/.test(r.url()) && !new RegExp(`${p}$`).test(r.url()), `${p} accessible : ${r.url()}`);
      }
      await r.goto(`${BASE}/membres`);
      assert(r.csrf, 'jeton CSRF non capturé');
      for (const q of ['Pousse', 'recrue07', 'corbeau', 'aigle']) {
        for (const kind of ['EXPENSE', 'CONTRIBUTION']) {
          const [status, code] = await post(r, await internalId(r, q), kind);
          assert(status === 403 && code !== 'csrf_invalide', `${q}/${kind} : statut ${status} (${code})`);
        }
      }
      const admin = await r.evaluate(
        async (csrf) =>
          (
            await fetch('/api/admin/recruit-role', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
              body: JSON.stringify({ confirm: true }),
            })
          ).status,
        r.csrf,
      );
      assert(admin === 403, `API d’administration : ${admin}`);
    },
  );

  // ======================= Recrue + Capitaine =======================
  const h = await newCtx(browser, desktop);
  await step(
    'Recrue + Capitaine (rôles cumulés) : les droits légitimes du Capitaine sont conservés (la Recrue n’est pas un refus)',
    async () => {
      await loginAs(h, 'recruecapitaine');
      await openFiche(h, 'recrue08');
      await ficheReady(h);
      assert(await h.getByRole('button', { name: ADD }).first().isVisible(), 'bouton d’écriture absent pour Recrue + Capitaine');
      await shot(h, '42-recrue-capitaine-fiche-desktop');
      await h.getByRole('button', { name: ADD }).first().click();
      const dlg = h.locator('dialog[open]');
      await dlg.locator('#don-montant').fill('12');
      await dlg.getByRole('button', { name: /Enregistrer l.argent/ }).click();
      await h
        .getByText(/enregistré\./)
        .first()
        .waitFor();
    },
  );

  // ======================= Téléphone =======================
  const phone = devices['iPhone 13'];
  const p = await newCtx(browser, { ...phone });
  await step('Téléphone 390 px (Recrue) : classement, finances, fiche en lecture seule, aucun défilement horizontal', async () => {
    await loginAs(p, 'recrue');
    await p.goto(`${BASE}/classement`);
    await p.getByRole('list', { name: 'Joueurs classés' }).waitFor();
    await noOverflow(p);
    await shot(p, '43-recrue-classement-mobile');
    await p.goto(`${BASE}/finances`);
    await p.getByRole('heading', { name: 'Meilleurs contributeurs' }).waitFor();
    await noOverflow(p);
    await shot(p, '44-recrue-finances-mobile');
    await openFiche(p, 'recrue07');
    await p.getByRole('heading', { name: 'Finances du joueur' }).waitFor();
    await p.locator('dialog dl[aria-label="Indicateurs financiers"]').waitFor();
    await p.waitForTimeout(300);
    await noOverflow(p);
    assert(!(await p.getByRole('button', { name: ADD }).count()), 'bouton d’écriture visible sur téléphone');
    await shot(p, '45-recrue-fiche-mobile');
  });
  await step('Téléphone : le menu de la Recrue ne propose ni administration ni annonces', async () => {
    await p.goto(`${BASE}/tableau-de-bord`);
    const burger = p.getByRole('button', { name: /menu/i }).first();
    if (await burger.count()) await burger.click();
    const t = await p.locator('body').innerText();
    assert(!/Administration/.test(t) && !/Mon profil/.test(t), 'entrée interdite dans le menu mobile');
  });

  await step('aucune erreur de console ni exception de page', async () => {
    if (consoleErrors.length) console.log('ERREURS DE CONSOLE :\n' + consoleErrors.join('\n---\n').slice(0, 4000));
    assert(consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  });

  await browser.close();
  const ko = results.filter((x) => x[0] === 'KO');
  console.log(`\n${results.length - ko.length} / ${results.length} étapes réussies`);
  if (ko.length) process.exitCode = 1;
})();
