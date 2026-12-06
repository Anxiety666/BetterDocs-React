// Essai navigateur de la phase 3 + complément « comptabilité » (manuel, hors CI) : Playwright + faux serveur Discord (test-support/fake-discord-server.ts).
// Parcours réel OAuth2 (aucun contournement d'authentification). Voir docs/RAPPORT-PHASE-3.md §Essais navigateur.
// Usage : node test-support/browser-trial-phase3.cjs  (site sur http://localhost:3000, base fraîche)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-3');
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
    .getByText(/Argent rapporté|Le détail des transactions/)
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
          idempotencyKey: 'trial-direct-' + kind.toLowerCase() + '-0123456789',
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
const ADD_EARNED = /Ajouter de l.argent rapporté/;
const ADD_SPENT = /Ajouter de l.argent dépensé/;
const indicators = (page) => page.locator('dialog dl[aria-label="Indicateurs financiers"]');

(async () => {
  const browser = await chromium.launch();
  const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };

  // ============================ Rôle réel Capitaine AVANT application : aucun privilège d'office ============================
  const c = await newCtx(browser, desktop);
  await step('Capitaine (identifiant réel) avant application des permissions : accès refusé, aucun privilège automatique', async () => {
    await loginAs(c, 'capitaine');
    assert(/acces-refuse/.test(c.url()), `URL : ${c.url()}`);
  });

  // ============================ Fondateur : vérification + application explicite ============================
  const f = await newCtx(browser, desktop);
  await step('Fondateur : le panneau constate les deux rôles réels sur le serveur et les permissions manquantes', async () => {
    await loginAs(f, 'fondateur');
    await f.goto(`${BASE}/admin/permissions`);
    await f.getByRole('heading', { name: /Rôles financiers/ }).waitFor();
    const sec = f.locator('section[aria-labelledby=finroles-titre]');
    await sec.getByText('1571924444367028272').waitFor();
    const t = await sec.innerText();
    assert(/1571924444367028272/.test(t) && /1571926147065847938/.test(t), 'identifiants absents');
    assert(!/Absent du serveur/.test(t), 'rôle déclaré absent alors qu’il existe');
    assert(/permissions? manquantes?/.test(t), 'permissions manquantes non signalées');
    await sec.scrollIntoViewIfNeeded();
    await shot(f, '16-roles-financiers-avant-desktop');
  });
  await step(
    'Fondateur : applique les permissions financières ; les deux rôles passent « À jour » ; rien d’administratif accordé',
    async () => {
      const sec = f.locator('section[aria-labelledby=finroles-titre]');
      await sec.getByRole('button', { name: 'Appliquer les permissions financières' }).click();
      await sec.getByRole('button', { name: 'Confirmer l’application' }).click(); // confirmation explicite (phase 3.1)
      await sec.getByText('Permissions financières ajoutées.').first().waitFor();
      await f.waitForTimeout(500);
      assert((await sec.getByText('À jour', { exact: true }).count()) === 3, 'les trois rôles devraient être à jour');
      await sec.scrollIntoViewIfNeeded();
      await shot(f, '17-roles-financiers-apres-desktop');
      const perms = await f.evaluate(async () => await (await fetch('/api/admin/roles', { credentials: 'same-origin' })).json());
      const roles = perms.roles ?? [];
      for (const id of ['1571924444367028272', '1571926147065847938']) {
        const r = roles.find((x) => x.id === id);
        assert(r, `rôle ${id} introuvable`);
        assert(!r.permissions.some((p) => /^admin\.|^permissions\.|^settings\./.test(p)), `permission d’administration accordée à ${id}`);
        assert(
          r.permissions.includes('contributions.create') && r.permissions.includes('contributions.correct'),
          `finances manquantes ${id}`,
        );
      }
      const a = roles
        .find((x) => x.id === '1571924444367028272')
        .permissions.slice()
        .sort()
        .join();
      const b = roles
        .find((x) => x.id === '1571926147065847938')
        .permissions.slice()
        .sort()
        .join();
      assert(a === b, 'Capitaine et Officier devraient avoir exactement les mêmes permissions');
    },
  );

  // ============================ Capitaine réel : classement de rentabilité ============================
  await step('Capitaine : lien « Classement de rentabilité » et « Finances du clan », aucune administration', async () => {
    // La session sans aucune permission a été fermée par l’accès refusé : le Capitaine se reconnecte (flux OAuth2 complet).
    await loginAs(c, 'capitaine');
    await c.goto(`${BASE}/tableau-de-bord`);
    const nav = await c.getByRole('navigation', { name: 'Navigation principale' }).innerText();
    assert(/Classement de rentabilité/.test(nav) && /Finances du clan/.test(nav), 'liens absents : ' + nav.replace(/\n/g, '|'));
    assert(!/Administration|Permissions/.test(nav), 'lien d’administration visible');
  });
  await step(
    'classement : tri par défaut = rentabilité ; ratio infini explicite ; non classés listés à part ; période Aujourd’hui',
    async () => {
      await c.goto(`${BASE}/classement`);
      await c.getByRole('list', { name: 'Joueurs classés' }).waitFor();
      assert((await c.locator('#lb-sort').inputValue()) === 'ratio', 'tri par défaut ≠ ratio');
      const first = await c.locator('ol[aria-label="Joueurs classés"] > li').first().innerText();
      assert(/∞/.test(first) && /aucune dépense/.test(first), `premier joueur sans ratio infini : ${first}`);
      const txt = await c.locator('main').innerText();
      assert(/Non classés \(/i.test(txt), 'section « Non classés » absente');
      for (const label of ['Aujourd’hui', 'Cette semaine', 'Ce mois-ci', 'Depuis toujours', 'Période personnalisée']) {
        assert(await c.getByRole('button', { name: label, exact: true }).isVisible(), `période « ${label} » absente`);
      }
      await shot(c, '18-classement-rentabilite-desktop');
      await c.getByRole('button', { name: 'Aujourd’hui', exact: true }).click();
      await c.waitForTimeout(700);
      await shot(c, '19-classement-aujourdhui-desktop');
      await c.getByRole('button', { name: 'Depuis toujours', exact: true }).click();
    },
  );
  await step('classement : tris alternatifs (bénéfice net, rapporté, dépensé, contributions) et période personnalisée', async () => {
    for (const v of ['net', 'earned', 'spent', 'count']) {
      await c.locator('#lb-sort').selectOption(v);
      await c.waitForTimeout(500);
      assert((await c.locator('ol[aria-label="Joueurs classés"] > li').count()) > 0 || v === 'spent', `aucune ligne pour ${v}`);
    }
    await c.locator('#lb-sort').selectOption('ratio');
    await c.getByRole('button', { name: 'Période personnalisée', exact: true }).click();
    assert(/au moins une date/.test(await c.locator('main').innerText()), 'invite à saisir une date absente');
    await c.locator('#lb-from').fill('2020-01-01');
    await c.waitForTimeout(600);
    await shot(c, '20-classement-periode-perso-desktop');
    await c.getByRole('button', { name: 'Depuis toujours', exact: true }).click();
  });
  await step(
    'tableau de bord financier : totaux, bilan net, ratio global, joueurs rentables/équilibrés/déficitaires, avertissement caisse',
    async () => {
      await c.goto(`${BASE}/finances`);
      await c.getByRole('heading', { name: 'Meilleurs contributeurs' }).waitFor();
      const t = await c.locator('main').innerText();
      for (const l of [
        'Total rapporté par les membres',
        'Total dépensé pour les membres',
        'Bilan financier net',
        'Ratio global de rentabilité',
        'Joueurs rentables',
        'Joueurs équilibrés',
        'Joueurs déficitaires',
      ]) {
        assert(t.includes(l), `« ${l} » absent`);
      }
      assert(/PAS le solde réel de la caisse/.test(t), 'avertissement « caisse réelle » absent');
      await shot(c, '21-finances-clan-desktop');
    },
  );

  // ============================ Fiche : indicateurs, deux boutons, saisie ============================
  await step('fiche : quatre indicateurs (rapporté vert, dépensé rouge, net, ratio), rang, deux boutons distincts', async () => {
    await openFiche(c, 'recrue08');
    await ficheReady(c);
    const ind = indicators(c);
    const t = await ind.innerText();
    for (const l of ['Argent rapporté', 'Argent dépensé', 'Bénéfice net', 'Ratio de rentabilité']) assert(t.includes(l), `« ${l} » absent`);
    assert(/∞/.test(t), 'ratio infini non affiché (aucune dépense)');
    const color = (label) =>
      ind
        .locator('div', { has: c.getByText(label, { exact: true }) })
        .first()
        .locator('dd span')
        .first()
        .evaluate((e) => getComputedStyle(e).color);
    const green = await color('Argent rapporté');
    const red = await color('Argent dépensé');
    assert(green !== red, 'couleurs identiques');
    assert(/Rang de rentabilité/.test(await c.locator('dialog').innerText()), 'rang absent');
    assert(await c.getByRole('button', { name: ADD_EARNED }).isVisible(), 'bouton « rapporté » absent');
    assert(await c.getByRole('button', { name: ADD_SPENT }).isVisible(), 'bouton « dépensé » absent');
    await shot(c, '22-fiche-finances-desktop');
  });
  await step(
    'saisie d’argent dépensé : validation, puis enregistrement (double clic = une seule transaction) ; le ratio infini devient fini',
    async () => {
      const count = async () => Number((await c.locator('dialog h4').first().innerText()).match(/\((\d+)\)/)[1]);
      const before = await count();
      await c.getByRole('button', { name: ADD_SPENT }).click();
      const form = c.locator('dialog[open] form');
      await form.locator('#don-montant').fill('12,5');
      await form.getByRole('button', { name: /Enregistrer l.argent dépensé/ }).click();
      await form.getByRole('alert').waitFor();
      assert(/entier/.test(await form.locator('#don-montant-aide').innerText()), 'message de validation absent');
      await form.locator('#don-montant').fill('10 000');
      await form.locator('#don-commentaire').fill('Équipement de test navigateur');
      await shot(c, '23-saisie-depense-desktop');
      await form.getByRole('button', { name: /Enregistrer l.argent dépensé/ }).dblclick();
      await c.getByText('Argent dépensé enregistré.').waitFor();
      await c.waitForTimeout(500);
      assert((await count()) === before + 1, `une seule transaction attendue (avant ${before}, après ${await count()})`);
      const t = await indicators(c).innerText();
      assert(!/∞/.test(t) && /10\s000/.test(t.replace(/ /g, ' ')), `indicateurs non mis à jour : ${t.replace(/\n/g, ' ')}`);
      assert(/Équipement de test navigateur/.test(await c.locator('dialog').innerText()), 'motif absent de l’historique');
      await shot(c, '24-fiche-apres-depense-desktop');
    },
  );
  await step('saisie d’argent rapporté (bouton distinct) ; filtre de l’historique par catégorie', async () => {
    await c.getByRole('button', { name: ADD_EARNED }).click();
    const form = c.locator('dialog[open] form');
    await form.locator('#don-montant').fill('25 000');
    await form.getByRole('button', { name: /Enregistrer l.argent rapporté/ }).click();
    await c.getByText('Argent rapporté enregistré.').waitFor();
    await c.getByRole('button', { name: 'Argent dépensé', exact: true }).last().click();
    await c.waitForTimeout(600);
    const items = await c.locator('dialog ul > li').allInnerTexts();
    assert(items.length > 0 && items.every((t) => /Dépensé/.test(t)), 'le filtre « Argent dépensé » laisse passer des contributions');
    await c.getByRole('button', { name: 'Tout', exact: true }).click();
    await c.waitForTimeout(600);
  });
  await step('correction (motif obligatoire, récapitulatif, ancien montant conservé) puis annulation (jamais de suppression)', async () => {
    await c.getByRole('button', { name: 'Corriger' }).first().click();
    const dlg = c.locator('dialog[open]').last();
    await dlg.locator('#rev-montant').fill('30000');
    assert(await dlg.getByRole('button', { name: 'Vérifier la correction' }).isDisabled(), 'correction possible sans motif');
    await dlg.locator('#rev-motif').fill('Erreur de saisie du montant');
    await dlg.getByRole('button', { name: 'Vérifier la correction' }).click();
    assert(/Vérifiez avant de confirmer/.test(await dlg.innerText()), 'récapitulatif absent');
    await shot(c, '25-correction-confirmation-desktop');
    await dlg.getByRole('button', { name: 'Confirmer la correction' }).click();
    await c.getByText(/Transaction corrigée/).waitFor();
    assert(/Corrigé \(initial : 25\s000/.test((await c.locator('dialog').innerText()).replace(/ /g, ' ')), 'montant initial non conservé');
    await shot(c, '26-correction-historique-desktop');
    await c.getByRole('button', { name: 'Annuler', exact: true }).first().click();
    const d2 = c.locator('dialog[open]').last();
    const confirm = d2.getByRole('button', { name: /Confirmer l.annulation/ });
    assert(await confirm.isDisabled(), 'annulation possible sans motif');
    await d2.locator('#rev-motif').fill('Transaction saisie pour le mauvais joueur');
    await confirm.click();
    await c.getByText(/Transaction annulée/).waitFor();
    assert(/Annulé/.test(await c.locator('dialog').innerText()), 'badge Annulé absent');
  });
  await step('hiérarchie : pas de bouton sur soi-même, un autre capitaine, un officier ni le fondateur', async () => {
    for (const name of ['Corbeau', 'Milan', 'Aquila', 'Aigle']) {
      await openFiche(c, name);
      await ficheReady(c);
      assert(!(await c.getByRole('button', { name: /Ajouter de l.argent/ }).count()), `bouton visible sur ${name}`);
    }
    await shot(c, '27-fiche-sans-bouton-hierarchie-desktop');
  });
  await step('API directe (jeton CSRF réel) : écriture sur soi-même / pair / supérieur → 403 ; contrôle positif → 201', async () => {
    assert(c.csrf, 'jeton CSRF non capturé');
    for (const q of ['corbeau', 'milan', 'aquila', 'aigle']) {
      for (const kind of ['EXPENSE', 'CONTRIBUTION']) {
        const [status, code] = await post(c, await internalId(c, q), kind);
        assert(status === 403, `${q}/${kind} : statut ${status} (${code})`);
      }
    }
    const [ok] = await post(c, await internalId(c, 'recrue09'), 'EXPENSE');
    assert(ok === 201, `contrôle positif : statut ${ok}`);
  });

  // ============================ Officier réel : mêmes droits financiers ============================
  const o = await newCtx(browser, desktop);
  await step('Officier (identifiant réel) : mêmes droits ; peut intervenir sur la fiche d’un Capitaine (rang supérieur)', async () => {
    await loginAs(o, 'officier');
    await openFiche(o, 'Corbeau');
    await ficheReady(o);
    assert(await o.getByRole('button', { name: ADD_EARNED }).isVisible(), 'bouton « rapporté » absent pour l’Officier');
    assert(await o.getByRole('button', { name: ADD_SPENT }).isVisible(), 'bouton « dépensé » absent pour l’Officier');
    await o.getByRole('button', { name: ADD_SPENT }).click();
    await o.locator('dialog[open] #don-montant').fill('777');
    await o.getByRole('button', { name: /Enregistrer l.argent dépensé/ }).click();
    await o.getByText('Argent dépensé enregistré.').waitFor();
    await shot(o, '28-officier-sur-capitaine-desktop');
    await openFiche(o, 'Aigle');
    await ficheReady(o);
    assert(!(await o.getByRole('button', { name: /Ajouter de l.argent/ }).count()), 'bouton sur le fondateur');
  });
  await step(
    'Capitaine : ne peut pas corriger la transaction que l’Officier a saisie pour lui (pas de bouton sur sa propre fiche)',
    async () => {
      await openFiche(c, 'Corbeau');
      await ficheReady(c);
      assert(/777/.test(await c.locator('dialog').innerText()), 'transaction de l’Officier absente de la fiche du Capitaine');
      assert(!(await c.getByRole('button', { name: /Corriger|Annuler/ }).count()), 'boutons de correction sur sa propre fiche');
    },
  );

  // ============================ Membre ordinaire : lecture seule ============================
  const m = await newCtx(browser, desktop);
  await step(
    'Membre (Ombre) : voit classement, finances du clan et fiches de tous (y compris la sienne) SANS aucun bouton d’écriture',
    async () => {
      await loginAs(m, 'membre');
      await m.goto(`${BASE}/classement`);
      await m.getByRole('list', { name: 'Joueurs classés' }).waitFor();
      await m.goto(`${BASE}/finances`);
      await m.getByRole('heading', { name: 'Meilleurs contributeurs' }).waitFor();
      for (const name of ['recrue08', 'Ombre']) {
        await openFiche(m, name);
        await ficheReady(m);
        assert(/Historique \(/.test(await m.locator('dialog').innerText()), `historique absent (${name})`);
        assert(!(await m.getByRole('button', { name: /Ajouter de l.argent|Corriger|Annuler/ }).count()), `bouton d’écriture sur ${name}`);
      }
      await shot(m, '29-membre-lecture-seule-desktop');
    },
  );
  await step('Membre : écriture directe via l’API refusée (403) pour les DEUX catégories ; aucune page d’administration', async () => {
    assert(m.csrf, 'jeton CSRF non capturé');
    for (const kind of ['EXPENSE', 'CONTRIBUTION']) {
      const [r, code] = await post(m, await internalId(m, 'recrue08'), kind);
      assert(r === 403 && code !== 'csrf_invalide', `${kind} : statut ${r} (${code})`);
    }
    await m.goto(`${BASE}/admin/permissions`);
    assert(/acces-refuse/.test(m.url()), m.url());
  });

  // ============================ TÉLÉPHONE — Officier ============================
  const phone = devices['iPhone 13'];
  const p = await newCtx(browser, { ...phone });
  await step('téléphone 390 px : classement, finances, fiche et saisie utilisables, aucun défilement horizontal', async () => {
    await loginAs(p, 'officier');
    await p.goto(`${BASE}/classement`);
    await p.getByRole('list', { name: 'Joueurs classés' }).waitFor();
    await noOverflow(p);
    await shot(p, '30-classement-mobile');
    await p.goto(`${BASE}/finances`);
    await p.getByRole('heading', { name: 'Meilleurs contributeurs' }).waitFor();
    await noOverflow(p);
    await shot(p, '31-finances-mobile');
    await openFiche(p, 'recrue07');
    await ficheReady(p);
    await noOverflow(p);
    await shot(p, '32-fiche-finances-mobile');
    await p.getByRole('button', { name: ADD_SPENT }).tap();
    await p.locator('dialog[open] #don-montant').waitFor();
    await noOverflow(p);
    await p.locator('dialog[open] #don-montant').fill('5000');
    await shot(p, '33-saisie-depense-mobile');
    await p.getByRole('button', { name: /Enregistrer l.argent dépensé/ }).tap();
    await p.getByText('Argent dépensé enregistré.').waitFor();
  });
  await step('téléphone : cibles tactiles ≥ 28 px pour les actions de saisie', async () => {
    const boxes = await p
      .locator('dialog button:visible')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    assert(boxes.length > 0 && boxes.every((h) => h >= 28), `hauteurs : ${boxes.join(',')}`);
  });

  await step('aucune erreur de console ni exception de page', async () => {
    assert(consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  });

  await browser.close();
  const ko = results.filter((r) => r[0] === 'KO');
  console.log(`\n${results.length - ko.length} / ${results.length} étapes réussies`);
  if (ko.length) process.exitCode = 1;
})();
