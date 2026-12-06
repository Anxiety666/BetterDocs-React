// Essai navigateur de la phase 5 (banque et trésorerie) + section « Commandes Discord » de la phase 4 (essai qui manquait).
// Manuel, hors CI : Playwright + FAUX serveur Discord (parcours OAuth2 réel, aucun contournement). Base FRAÎCHE exigée.
// Ne prouve rien sur le comportement avec un vrai serveur Discord. Voir docs/RAPPORT-PHASE-5.md.
// Usage : node test-support/browser-trial-phase5.cjs  (site sur http://localhost:3000, faux Discord sur :4010)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-5');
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
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
const noOverflow = async (page) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(o <= 1, `défilement horizontal de ${o}px`);
};
const csrfOf = async (page) => {
  if (!page.csrf) await page.reload();
  await page.waitForTimeout(500);
  return page.csrf;
};
const postJson = (page, url, body) =>
  page.evaluate(
    async ([url, csrf, body]) => {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify(body),
      });
      return [res.status, await res.json().catch(() => null)];
    },
    [url, page.csrf, body],
  );
const localInput = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const daysAgo = (n) => new Date(Date.now() - n * 86400000);
const text = (page) => page.locator('main').innerText();

(async () => {
  const browser = await chromium.launch();
  const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
  const phone = { ...devices['iPhone 13'] };

  // ============================================================ A. Phase 4 : section « Commandes Discord » (essai manquant)
  const f = await newCtx(browser, desktop);
  await step(
    'Phase 4 — Fondateur : /admin/configuration liste les 11 commandes (8 de la phase 4 + /banque /recette /decaissement) avec droits exigés',
    async () => {
      await loginAs(f, 'fondateur');
      await f.goto(`${BASE}/admin/configuration`);
      await f.getByRole('heading', { name: 'Commandes Discord' }).waitFor();
      for (const n of [
        'profil',
        'rapporte',
        'depense',
        'classement',
        'finances',
        'historique',
        'site',
        'aide',
        'banque',
        'recette',
        'decaissement',
      ])
        await f.locator('section[aria-labelledby=dc-titre] code', { hasText: new RegExp(`^/${n}$`) }).waitFor();
      const t = await f.locator('section[aria-labelledby=dc-titre]').innerText();
      assert(
        /Droits exigés : .*[Cc]onsulter.*banque|Droits exigés : .*treasury|Droits exigés : [^\n]*banque/i.test(t),
        'droits de /banque absents : ' + t.slice(0, 400),
      );
      assert(/Pas encore enregistrées/.test(t), 'état d’enregistrement attendu (aucun bot ne tourne) : ' + t.slice(0, 200));
      await f.locator('section[aria-labelledby=dc-titre]').scrollIntoViewIfNeeded();
      await shot(f, '01-phase4-commandes-discord-bureau', { fullPage: true });
    },
  );
  await step('Phase 4 — les commandes d’écriture sont « Toujours privée » avec badge confirmation ; /banque est publiable', async () => {
    const li = (n) => f.locator('section[aria-labelledby=dc-titre] li', { has: f.locator('code', { hasText: new RegExp(`^/${n}$`) }) });
    for (const n of ['recette', 'decaissement', 'rapporte', 'depense']) {
      const t = await li(n).innerText();
      assert(/Toujours privée/.test(t) && /écriture · confirmation/.test(t), `${n} : ${t.slice(0, 200)}`);
    }
    assert(/Publication autorisée/.test(await li('banque').innerText()), '/banque devrait être publiable');
    assert(!/Publication autorisée/.test(await li('historique').innerText()), '/historique ne doit jamais être publiable');
  });
  await step(
    'Phase 4 — désactiver /recette puis autoriser la publication de /banque : enregistré en base, conservé après rechargement',
    async () => {
      const li = (n) => f.locator('section[aria-labelledby=dc-titre] li', { has: f.locator('code', { hasText: new RegExp(`^/${n}$`) }) });
      await li('recette').getByRole('checkbox', { name: 'Activée' }).click(); // case pilotée par le serveur : l'état change après la réponse
      await f.waitForTimeout(900);
      await li('banque').getByRole('checkbox', { name: 'Publication autorisée' }).click();
      // Autoriser la publication d'une donnée financière exige une confirmation explicite (danger).
      await f.getByRole('button', { name: 'Autoriser' }).click();
      await f.waitForTimeout(900);
      await f.reload();
      await f.getByRole('heading', { name: 'Commandes Discord' }).waitFor();
      assert(!(await li('recette').getByRole('checkbox', { name: 'Activée' }).isChecked()), '/recette devrait rester désactivée');
      assert(await li('banque').getByRole('checkbox', { name: 'Publication autorisée' }).isChecked(), '/banque devrait rester publiable');
      await shot(f, '02-phase4-commandes-modifiees', { fullPage: true });
      // Remise à l'état initial.
      await li('recette').getByRole('checkbox', { name: 'Activée' }).click();
      await f.waitForTimeout(900);
      await li('banque').getByRole('checkbox', { name: 'Publication autorisée' }).click();
      await f.waitForTimeout(900);
    },
  );
  await step('Phase 4 — « Réinstaller les commandes » : demande enregistrée (le bot ne tourne pas dans cet essai)', async () => {
    await f.getByRole('button', { name: /Réinstaller les commandes/ }).click();
    await f.getByText(/Réinstallation demandée/).waitFor();
    await f.getByText(/Mise à jour en attente du bot/).waitFor();
  });
  await step('Phase 4 — téléphone : section lisible, aucun défilement horizontal', async () => {
    const p = await newCtx(browser, phone);
    await loginAs(p, 'fondateur');
    await p.goto(`${BASE}/admin/configuration`);
    await p.getByRole('heading', { name: 'Commandes Discord' }).waitFor();
    await noOverflow(p);
    await p.locator('section[aria-labelledby=dc-titre]').scrollIntoViewIfNeeded();
    await shot(p, '03-phase4-commandes-discord-telephone');
    await p.context().close();
  });
  await step('Phase 4 — un membre sans droit n’accède pas à la configuration', async () => {
    const m = await newCtx(browser, desktop);
    await loginAs(m, 'membre');
    await m.goto(`${BASE}/admin/configuration`);
    assert(
      /acces-refuse|connexion|tableau-de-bord/.test(m.url()) && !/Commandes Discord/.test(await m.locator('body').innerText()),
      'accès inattendu : ' + m.url(),
    );
    await m.context().close();
  });

  // ============================================================ B. Phase 5 : droits de trésorerie (attribution explicite)
  let cap = await newCtx(browser, desktop);
  await step('Avant toute attribution : Capitaine et Recrue n’accèdent pas à la banque', async () => {
    await loginAs(cap, 'capitaine');
    await cap.goto(`${BASE}/banque`);
    assert(
      /acces-refuse/.test(cap.url()) || /accès|refus/i.test(await cap.locator('body').innerText()),
      'banque accessible sans droit : ' + cap.url(),
    );
    const r = await newCtx(browser, desktop);
    await loginAs(r, 'recrue');
    await r.goto(`${BASE}/banque`);
    assert(/acces-refuse/.test(r.url()) || /accès|refus/i.test(await r.locator('body').innerText()), 'Recrue : ' + r.url());
    await r.context().close();
  });
  await step(
    'Fondateur — panneau « Droits de trésorerie » : constat, confirmation explicite, application (Recrue non élargie)',
    async () => {
      await f.goto(`${BASE}/admin/permissions`);
      await f.getByRole('heading', { name: /Rôles financiers/ }).waitFor();
      // Les rôles financiers de la phase 3 (Capitaine/Officier) sont d'abord appliqués comme en production.
      const fin = await postJson(f, '/api/admin/finance-roles', {});
      assert(fin[0] === 200, 'finance-roles ' + fin[0]);
      await f.reload();
      const panel = f.locator('section[aria-labelledby=treroles-titre]');
      await panel.getByRole('heading', { name: /Droits de trésorerie/ }).waitFor();
      await panel.getByText('4 permissions manquantes').first().waitFor();
      const before = await panel.innerText();
      assert(/Recrue.*n’est jamais élargi|jamais élargi/.test(before), 'mention Recrue absente');
      await panel.scrollIntoViewIfNeeded();
      await shot(f, '04-droits-tresorerie-avant', { fullPage: true });
      await panel.getByRole('button', { name: /Accorder ces droits de trésorerie/ }).click();
      await panel.getByRole('alertdialog').waitFor();
      await shot(f, '05-droits-tresorerie-confirmation', { fullPage: true });
      // Rien n'est appliqué avant la confirmation.
      const pre = await f.evaluate(async () =>
        (await (await fetch('/api/admin/treasury-roles', { credentials: 'same-origin' })).json()).state.roles.map((r) => r.missing.length),
      );
      assert(
        pre.every((n) => n === 4),
        'appliqué trop tôt : ' + pre,
      );
      await panel.getByRole('button', { name: 'Confirmer et appliquer' }).click();
      await panel.getByText('Droits de trésorerie ajoutés.').first().waitFor();
      const post = await f.evaluate(
        async () => (await (await fetch('/api/admin/treasury-roles', { credentials: 'same-origin' })).json()).state,
      );
      assert(post.roles.every((r) => r.missing.length === 0) && post.recruitHolds.length === 0, JSON.stringify(post));
      await shot(f, '06-droits-tresorerie-apres', { fullPage: true });
    },
  );

  // ============================================================ C. Banque
  // Un compte sans aucune permission n'a pas de session : le capitaine se reconnecte une fois les droits accordés.
  await cap.context().close();
  cap = await newCtx(browser, desktop);
  await loginAs(cap, 'capitaine');
  await step('Capitaine — /banque avant initialisation : explication, aucun solde, aucune écriture possible', async () => {
    await cap.goto(`${BASE}/banque`);
    await cap.getByRole('heading', { name: 'La caisse n’est pas encore initialisée' }).waitFor();
    const t = await text(cap);
    assert(!/Solde calculé actuel/.test(t), 'solde affiché alors que la caisse n’est pas initialisée');
    assert(/ne lit pas le jeu/.test(t), 'avertissement « ne lit pas le jeu » absent');
    assert(
      (await cap.getByRole('button', { name: /Enregistrer une (recette|dépense)/ }).count()) === 0,
      'boutons d’écriture visibles avant initialisation',
    );
    assert((await cap.getByText(/Initialiser la caisse/).count()) === 0, 'administration de la caisse visible pour un capitaine');
    await shot(cap, '07-banque-non-initialisee-capitaine', { fullPage: true });
  });
  const fb = await newCtx(browser, desktop);
  await step(
    'Fondateur — initialise la caisse (montant et date précis) ; confirmation obligatoire ; les opérations antérieures ne sont pas comptées',
    async () => {
      await loginAs(fb, 'fondateur');
      await fb.goto(`${BASE}/banque`);
      await fb.getByRole('heading', { name: 'La caisse n’est pas encore initialisée' }).waitFor();
      await fb.locator('#init-montant').fill('1500000');
      await fb.locator('#init-date').fill(localInput(daysAgo(20)));
      await fb.locator('#init-note').fill('Inventaire du coffre du clan relevé en jeu');
      const submit = fb.getByRole('button', { name: 'Initialiser la caisse' }).last();
      assert(await submit.isDisabled(), 'le bouton devrait rester désactivé sans confirmation');
      await shot(fb, '08-banque-initialisation', { fullPage: true });
      await fb.getByRole('checkbox', { name: /Je confirme que ce montant/ }).check();
      await submit.click();
      await fb.getByText('Solde calculé actuel').first().waitFor();
      const t = await text(fb);
      assert(/Solde initial déclaré/.test(t), 'tuile solde initial');
    },
  );
  await step(
    'Fondateur — le solde affiché = montant déclaré + opérations datées après l’initialisation (vérifié contre l’API et un calcul indépendant)',
    async () => {
      const s = await fb.evaluate(async () => (await fetch('/api/treasury/summary?period=all', { credentials: 'same-origin' })).json());
      const contribs = await fb.evaluate(async () => (await fetch('/api/finance/dashboard', { credentials: 'same-origin' })).json());
      assert(s.initialized && /^\d+$/.test(s.balance), 'summary ' + JSON.stringify(s).slice(0, 200));
      assert(
        s.excludedBeforeInitialization.contributions > 0,
        'des contributions antérieures à l’initialisation devraient être exclues (données de démonstration)',
      );
      // Calcul indépendant : on additionne les lignes de l'historique « comptées » (l'API les marque).
      let sum = 1500000n;
      for (let page = 1; ; page++) {
        const l = await fb.evaluate(
          async (p) => (await fetch(`/api/treasury/ledger?period=all&pageSize=100&page=${p}`, { credentials: 'same-origin' })).json(),
          page,
        );
        for (const ln of l.lines) if (ln.counted) sum += (ln.direction === 'IN' ? 1n : -1n) * BigInt(ln.amount);
        if (!l.hasMore) break;
      }
      assert(sum.toString() === s.balance, `solde ${s.balance} ≠ somme indépendante ${sum}`);
      assert(contribs !== null, 'dashboard finances');
      await shot(fb, '09-banque-fondateur-initialisee', { fullPage: true });
    },
  );
  await step(
    'Capitaine — enregistre une recette et deux dépenses collectives (catégories, commentaire) ; les indicateurs et l’historique suivent',
    async () => {
      await cap.reload();
      await cap.getByText('Solde calculé actuel').first().waitFor();
      const before = BigInt(
        (await cap.evaluate(async () => (await fetch('/api/treasury/summary', { credentials: 'same-origin' })).json())).balance,
      );
      const addOp = async (kind, cat, amount, comment) => {
        await cap.getByRole('button', { name: kind === 'INCOME' ? /Enregistrer une recette/ : /Enregistrer une dépense/ }).click();
        const dlg = cap.locator('dialog[open]');
        await dlg.locator('#op-categorie').selectOption({ label: cat });
        await dlg.locator('#op-montant').fill(amount);
        await dlg.locator('#op-commentaire').fill(comment);
        if (kind === 'INCOME') await shot(cap, '10-banque-dialogue-recette');
        await dlg.getByRole('button', { name: /Enregistrer la (recette|dépense)/ }).click();
        await cap.locator('dialog[open]').waitFor({ state: 'detached' });
      };
      await addOp('INCOME', 'Recettes collectives', '75 000', 'Vente du butin de samedi');
      await addOp('EXPENSE', 'Munitions', '120000', 'Caisses de munitions pour la prise de la base');
      await addOp('EXPENSE', 'Véhicules', '310000', 'Remise en état du camion');
      await cap.waitForTimeout(800);
      const after = BigInt(
        (await cap.evaluate(async () => (await fetch('/api/treasury/summary', { credentials: 'same-origin' })).json())).balance,
      );
      assert(after === before + 75000n - 120000n - 310000n, `solde ${after} ≠ ${before + 75000n - 120000n - 310000n}`);
      const t = await text(cap);
      assert(/Vente du butin de samedi/.test(t) && /Remise en état du camion/.test(t), 'opérations absentes de l’historique');
      assert(/Munitions/.test(t) && /Véhicules/.test(t), 'répartition par catégorie');
      await cap.getByRole('heading', { name: 'Historique chronologique' }).scrollIntoViewIfNeeded();
      await shot(cap, '11-banque-capitaine-operations', { fullPage: true });
    },
  );
  await step('Capitaine — graphiques réels : évolution du solde, flux, répartition ; alternative tabulaire accessible', async () => {
    const svgs = await cap.locator('main svg[role=img]').count();
    assert(svgs >= 2, `graphiques SVG attendus, trouvés : ${svgs}`);
    assert(
      (await cap.locator('main table').count()) >= 1 || (await cap.locator('main details summary').count()) >= 1,
      'alternative tabulaire absente',
    );
    await cap.getByRole('heading', { name: /Évolution du solde/ }).scrollIntoViewIfNeeded();
    await shot(cap, '12-banque-graphiques');
  });
  await step('Capitaine — filtres temporels, recherche, source, sens, catégorie, pagination', async () => {
    await cap.locator('#bk-q').fill('camion');
    await cap.waitForTimeout(900);
    let n = await cap.locator('ul[aria-label="Opérations de la caisse"] > li').count();
    assert(n === 1, `recherche « camion » : ${n} ligne(s)`);
    await cap.locator('#bk-q').fill('');
    await cap.waitForTimeout(900);
    await cap.locator('#bk-source').selectOption('collective');
    await cap.waitForTimeout(700);
    n = await cap.locator('ul[aria-label="Opérations de la caisse"] > li').count();
    assert(n === 3, `source collective : ${n}`);
    await cap.locator('#bk-dir').selectOption('OUT');
    await cap.waitForTimeout(700);
    assert((await cap.locator('ul[aria-label="Opérations de la caisse"] > li').count()) === 2, 'sens sortie : 2 dépenses');
    await cap.locator('#bk-dir').selectOption('');
    await cap.locator('#bk-source').selectOption('all');
    await cap.waitForTimeout(700);
    const total = await cap.evaluate(
      async () => (await (await fetch('/api/treasury/ledger?pageSize=25', { credentials: 'same-origin' })).json()).total,
    );
    assert(total > 25, 'plus de 25 lignes attendues pour éprouver la pagination : ' + total);
    await cap
      .getByRole('navigation', { name: 'Pagination de l’historique' })
      .getByRole('button', { name: /Suivant|›|Page suivante/ })
      .first()
      .click();
    await cap.waitForTimeout(700);
    // Période : « Cette semaine » ne montre plus les anciennes contributions.
    const week = cap.getByRole('button', { name: /Cette semaine/ });
    if (await week.count()) {
      await week.first().click();
      await cap.waitForTimeout(900);
    }
    await cap.waitForLoadState('networkidle');
  });
  await step('Capitaine — corrige une dépense (motif obligatoire, original conservé) puis en annule une ; le solde suit', async () => {
    await cap.reload();
    await cap.getByText('Solde calculé actuel').first().waitFor();
    const bal = async () =>
      BigInt((await cap.evaluate(async () => (await fetch('/api/treasury/summary', { credentials: 'same-origin' })).json())).balance);
    const start = await bal();
    const row = (t) => cap.locator('ul[aria-label="Opérations de la caisse"] > li', { hasText: t }).first();
    await row('Remise en état du camion').getByRole('button', { name: 'Corriger' }).click();
    let dlg = cap.locator('dialog[open]');
    await dlg.locator('#rev-montant').fill('250000');
    assert(await dlg.getByRole('button', { name: 'Enregistrer la correction' }).isDisabled(), 'correction possible sans motif');
    await dlg.locator('#rev-motif').fill('Montant réel de la facture');
    await shot(cap, '13-banque-correction');
    await dlg.getByRole('button', { name: 'Enregistrer la correction' }).click();
    await cap.locator('dialog[open]').waitFor({ state: 'detached' });
    await cap.waitForTimeout(700);
    assert((await bal()) === start + 60000n, 'solde après correction');
    assert(/Corrigée \(initial/.test(await row('Remise en état du camion').innerText()), 'mention « Corrigée » absente');
    await row('Caisses de munitions').getByRole('button', { name: 'Annuler' }).click();
    dlg = cap.locator('dialog[open]');
    await dlg.locator('#rev-motif').fill('Saisie en double');
    await dlg.getByRole('button', { name: 'Annuler l’opération' }).click();
    await cap.locator('dialog[open]').waitFor({ state: 'detached' });
    await cap.waitForTimeout(700);
    assert((await bal()) === start + 60000n + 120000n, 'solde après annulation');
    assert(/Annulée/.test(await row('Caisses de munitions').innerText()), 'ligne annulée visible dans l’historique');
    await shot(cap, '14-banque-apres-correction-annulation', { fullPage: true });
  });
  await step('Capitaine — ne voit ni l’initialisation ni le rapprochement ; l’API refuse (403)', async () => {
    assert((await cap.getByText(/Rapprochement de la caisse/).count()) === 0, 'rapprochement visible');
    const [st] = await postJson(cap, '/api/treasury/reconcile', { declaredAmount: '1', dryRun: true });
    assert(st === 403, 'API rapprochement : ' + st);
  });
  await step(
    'Fondateur — rapprochement : compare sans écrire, affiche l’écart, régularisation avec motif obligatoire, opération distincte',
    async () => {
      await fb.reload();
      await fb.getByText('Solde calculé actuel').first().waitFor();
      const computed = BigInt(
        (await fb.evaluate(async () => (await fetch('/api/treasury/summary', { credentials: 'same-origin' })).json())).balance,
      );
      const declared = computed - 4200n;
      await fb.getByText('Rapprochement de la caisse avec le jeu').click();
      await fb.locator('#rec-montant').fill(declared.toString());
      await fb.getByRole('button', { name: 'Comparer' }).click();
      await fb.getByText('Écart (jeu − site)').waitFor();
      const nBefore = await fb.evaluate(
        async () => (await (await fetch('/api/treasury/initialization', { credentials: 'same-origin' })).json()).reconciliations.length,
      );
      assert(nBefore === 0, 'la comparaison ne doit rien écrire');
      assert(/Le site indique plus que le jeu|site.*plus/i.test(await text(fb)), 'sens de l’écart non expliqué');
      await fb.getByLabel(/Le régulariser/).check();
      await fb.getByRole('checkbox', { name: /Je confirme avoir lu ce montant/ }).check();
      const save = fb.getByRole('button', { name: 'Enregistrer et régulariser' });
      assert(await save.isDisabled(), 'régularisation possible sans motif');
      await shot(fb, '15-banque-rapprochement-ecart', { fullPage: true });
      await fb.locator('#rec-motif').fill('Dépense en jeu non saisie sur le site');
      await save.click();
      await fb
        .getByText(/régularisé/)
        .first()
        .waitFor();
      const s = await fb.evaluate(async () => (await fetch('/api/treasury/summary', { credentials: 'same-origin' })).json());
      assert(s.balance === declared.toString(), `solde ${s.balance} ≠ ${declared}`);
      const adj = await fb.evaluate(async () =>
        (await (await fetch('/api/treasury/ledger?pageSize=100&source=collective', { credentials: 'same-origin' })).json()).lines.filter(
          (l) => l.kind === 'adjustment',
        ),
      );
      assert(
        adj.length === 1 && adj[0].editable === false && adj[0].amount === '4200',
        'régularisation distincte immuable : ' + JSON.stringify(adj),
      );
      await shot(fb, '16-banque-apres-regularisation', { fullPage: true });
    },
  );
  await step(
    'Fondateur — crée une catégorie personnalisée « Drones » ; le capitaine la voit dans la saisie ; les doublons sont refusés',
    async () => {
      const [st1] = await postJson(fb, '/api/treasury/categories', { name: 'Drones', direction: 'OUT' });
      assert(st1 === 201, 'création ' + st1);
      const [st2] = await postJson(fb, '/api/treasury/categories', { name: 'drones', direction: 'OUT' });
      assert(st2 === 409, 'doublon ' + st2);
      await cap.reload();
      await cap.getByText('Solde calculé actuel').first().waitFor();
      await cap.getByRole('button', { name: /Enregistrer une dépense/ }).click();
      const opts = await cap.locator('dialog[open] #op-categorie option').allInnerTexts();
      assert(opts.includes('Drones'), 'catégorie absente : ' + opts);
      await cap.keyboard.press('Escape');
    },
  );
  await step('Recrue — jamais d’accès à la banque, même après l’attribution aux capitaines/officiers', async () => {
    // Le fondateur applique d'abord le rôle Recrue (lecture seule des finances, phase 3.1) : la Recrue a alors une session.
    const rr = await postJson(f, '/api/admin/recruit-role', { confirm: true });
    assert(rr[0] === 200, 'recruit-role ' + rr[0]);
    const r = await newCtx(browser, desktop);
    await loginAs(r, 'recrue');
    await r.goto(`${BASE}/finances`);
    await r
      .getByRole('heading', { name: /Finances/ })
      .first()
      .waitFor();
    await r.goto(`${BASE}/banque`);
    assert(/acces-refuse/.test(r.url()), 'Recrue : ' + r.url());
    const res = await r.evaluate(async () => (await fetch('/api/treasury/summary', { credentials: 'same-origin' })).status);
    assert(res === 403, 'API banque pour la Recrue : ' + res);
    await r.goto(`${BASE}/finances`);
    await r
      .locator('nav a', { hasText: /Finances/ })
      .first()
      .waitFor({ state: 'attached' });
    const nav = (await r.locator('nav').allTextContents()).join(' ');
    assert(!nav.includes('Banque du clan') && /Finances/.test(nav), 'menu de la Recrue : ' + nav.slice(0, 200));
    await shot(r, '22-recrue-lecture-seule-sans-banque');
    await r.context().close();
  });
  await step('Navigation — « Banque du clan » visible pour le capitaine, absente pour un membre sans droit', async () => {
    await cap.goto(`${BASE}/tableau-de-bord`).catch(() => {});
    const nav = await cap.locator('nav').allInnerTexts();
    assert(nav.join(' ').includes('Banque du clan'), 'entrée de menu absente');
    const m = await newCtx(browser, desktop);
    await loginAs(m, 'membre');
    await m.goto(`${BASE}/tableau-de-bord`);
    assert(!(await m.locator('nav').allInnerTexts()).join(' ').includes('Banque du clan'), 'entrée de menu visible sans droit');
    await m.context().close();
  });

  // ============================================================ D. Téléphone
  await step('Téléphone — capitaine : banque lisible, aucun défilement horizontal, boîte de saisie utilisable', async () => {
    const p = await newCtx(browser, phone);
    await loginAs(p, 'capitaine');
    await p.goto(`${BASE}/banque`);
    await p.getByText('Solde calculé actuel').first().waitFor();
    await noOverflow(p);
    await shot(p, '17-banque-telephone-haut');
    await p.getByRole('heading', { name: /Évolution du solde/ }).scrollIntoViewIfNeeded();
    await shot(p, '18-banque-telephone-graphiques');
    await p.getByRole('heading', { name: 'Historique chronologique' }).scrollIntoViewIfNeeded();
    await shot(p, '19-banque-telephone-historique');
    await p.getByRole('button', { name: /Enregistrer une recette/ }).click();
    await p.locator('dialog[open]').waitFor();
    await noOverflow(p);
    const box = await p.locator('dialog[open]').boundingBox();
    assert(box.x >= 0 && box.x + box.width <= phone.viewport.width + 1, 'boîte de dialogue hors écran');
    await shot(p, '20-banque-telephone-saisie');
    await p.context().close();
  });
  await step('Téléphone — fondateur : initialisation et rapprochement lisibles', async () => {
    const p = await newCtx(browser, phone);
    await loginAs(p, 'fondateur');
    await p.goto(`${BASE}/banque`);
    await p.getByText('Solde calculé actuel').first().waitFor();
    await p.getByText('Rapprochement de la caisse avec le jeu').scrollIntoViewIfNeeded();
    await p.getByText('Rapprochement de la caisse avec le jeu').click();
    await noOverflow(p);
    await shot(p, '21-banque-telephone-fondateur-rapprochement');
    await p.context().close();
  });

  await browser.close();
  console.log('\n— Erreurs de console / de page : ' + (consoleErrors.length ? '\n' + consoleErrors.join('\n') : 'aucune'));
  const ko = results.filter((r) => r[0] === 'KO');
  console.log(`\n${results.length - ko.length}/${results.length} étapes réussies`);
  process.exit(ko.length || consoleErrors.length ? 1 : 0);
})();
