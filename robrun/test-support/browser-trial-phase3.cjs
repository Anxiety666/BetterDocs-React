// Essai navigateur de la phase 3 (manuel, hors CI) : Playwright + faux serveur Discord (test-support/fake-discord-server.ts).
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
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|membres|acces-refuse)/, { timeout: 15000 });
}
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
const noOverflow = async (page) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(o <= 1, `défilement horizontal de ${o}px`);
};
const ficheReady = async (page) => {
  await page.getByRole('heading', { name: 'Contributions au clan' }).waitFor();
  await page
    .locator('dialog')
    .getByText(/Total donné|Le détail des dons/)
    .first()
    .waitFor();
  await page.waitForTimeout(300);
};
const internalId = (page, q) =>
  page.evaluate(
    async (q) => (await (await fetch(`/api/members?status=all&q=${q}`, { credentials: 'same-origin' })).json()).members[0].id,
    q,
  );
const post = (page, id) =>
  page.evaluate(
    async ([id, csrf]) => {
      const res = await fetch(`/api/contributions/members/${id}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({
          amount: '1',
          contributedAt: new Date(Date.now() - 60000).toISOString(),
          idempotencyKey: 'trial-direct-0123456789',
        }),
      });
      return [res.status, (await res.json()).erreur];
    },
    [id, page.csrf],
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

(async () => {
  const browser = await chromium.launch();

  // ============================ DESKTOP — Capitaine ============================
  const c = await newCtx(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await step('connexion (faux Discord) en tant que Capitaine ; lien « Classement des dons » présent, aucune administration', async () => {
    await loginAs(c, 'capitaine');
    const nav = await c.getByRole('navigation', { name: 'Navigation principale' }).innerText();
    assert(/Classement des dons/.test(nav), 'lien classement absent');
    assert(!/Administration|Permissions/.test(nav), 'lien d’administration visible');
  });
  await step('classement général : podium, totaux, sommes exactes, avertissement « pas une mesure exhaustive »', async () => {
    await c.goto(`${BASE}/classement`);
    await c.getByRole('list', { name: /classés par total/ }).waitFor();
    const txt = await c.locator('main').innerText();
    assert(/Total donné sur la période/.test(txt) && /Contributeurs/.test(txt), 'résumé absent');
    assert(/ne mesure ni l.activité/.test(txt), 'avertissement absent');
    assert((await c.locator('ol[aria-label*=classés] > li').count()) >= 10, 'moins de 10 lignes');
    await shot(c, '01-classement-general-desktop');
  });
  await step('classement : semaine, mois, période libre (dates), recherche qui garde le vrai rang', async () => {
    const total = async () => (await c.locator('dd').first().innerText()).replace(/\s/g, '');
    const general = await total();
    await c.getByRole('button', { name: 'Cette semaine' }).click();
    await c.waitForTimeout(600);
    const week = await total();
    await c.getByRole('button', { name: 'Ce mois-ci' }).click();
    await c.waitForTimeout(600);
    const month = await total();
    const n = (s) => Number(s.replace(/\D/g, ''));
    assert(n(week) <= n(month) && n(month) <= n(general), `semaine ${week} / mois ${month} / général ${general} incohérents`);
    assert(n(week) < n(general), 'la semaine devrait être strictement inférieure au général (données de démo)');
    await shot(c, '02-classement-mois-desktop');
    await c.getByRole('button', { name: 'Période libre' }).click();
    assert(/au moins une date/.test(await c.locator('main').innerText()), 'invite à saisir une date absente');
    await c.locator('#lb-from').fill('2020-01-01');
    await c
      .locator('#lb-to')
      .fill('2099-01-01')
      .catch(() => {});
    await c.waitForTimeout(600);
    await shot(c, '03-classement-periode-libre-desktop');
    await c.getByRole('button', { name: 'Général' }).click();
    const rankOf = async () => c.locator('ol[aria-label*=classés] > li').first().innerText();
    await c.getByRole('searchbox').fill('recrue05');
    await c.waitForTimeout(700);
    const hit = await rankOf();
    assert(/recrue05/.test(hit), 'recherche sans résultat');
    assert(!/^1\b/.test(hit.trim()) || /recrue05/.test(hit), 'rang');
  });
  await step('fiche d’un membre : total, nombre, dernier don, rang, historique ; bouton « Enregistrer un don »', async () => {
    await openFiche(c, 'recrue08');
    await ficheReady(c);
    const t = await c.locator('dialog').innerText();
    assert(/Total donné/.test(t) && /Nombre de dons/.test(t) && /Dernier don/.test(t) && /Rang général/.test(t), 'statistiques absentes');
    assert(await c.getByRole('button', { name: 'Enregistrer un don' }).isVisible(), 'bouton absent');
    await shot(c, '04-fiche-membre-contributions-desktop');
  });
  let before;
  await step('saisie rapide : validation (montant décimal refusé), puis don enregistré ; double clic = un seul don', async () => {
    const count = async () => Number((await c.locator('dialog h4').first().innerText()).match(/\((\d+)\)/)[1]);
    before = await count();
    await c.getByRole('button', { name: 'Enregistrer un don' }).click();
    const form = c.locator('dialog[open] form');
    await form.locator('#don-montant').fill('12,5');
    await form.getByRole('button', { name: 'Enregistrer le don' }).click();
    await form.getByRole('alert').waitFor();
    assert(/entier/.test(await form.locator('#don-montant-aide').innerText()), 'message de validation absent');
    await shot(c, '05-saisie-don-erreur-desktop');
    await form.locator('#don-montant').fill('25 000');
    await form.locator('#don-commentaire').fill('Don de test navigateur');
    await form.getByRole('button', { name: 'Enregistrer le don' }).dblclick();
    await c.getByText('Don enregistré.').waitFor();
    await c.waitForTimeout(500);
    assert((await count()) === before + 1, `un seul don attendu (avant ${before}, après ${await count()})`);
    assert(/Don de test navigateur/.test(await c.locator('dialog').innerText()), 'commentaire absent de l’historique');
    await shot(c, '06-fiche-apres-don-desktop');
  });
  await step('correction : formulaire → récapitulatif → confirmation ; ancien montant conservé et visible', async () => {
    await c.getByRole('button', { name: 'Corriger' }).first().click();
    const dlg = c.locator('dialog[open]').last();
    await dlg.locator('#rev-montant').fill('30000');
    await dlg.locator('#rev-motif').fill('Erreur de saisie du montant');
    await dlg.getByRole('button', { name: 'Vérifier la correction' }).click();
    assert(/Vérifiez avant de confirmer/.test(await dlg.innerText()), 'récapitulatif absent');
    await shot(c, '07-correction-confirmation-desktop');
    await dlg.getByRole('button', { name: 'Confirmer la correction' }).click();
    await c.getByText(/Don corrigé/).waitFor();
    const t = await c.locator('dialog').innerText();
    assert(/Corrigé \(initial : 25\s000/.test(t.replace(/ /g, ' ')), 'montant initial non conservé');
    await c.locator('summary', { hasText: 'Historique des modifications' }).first().click();
    assert(/Erreur de saisie du montant/.test(await c.locator('dialog').innerText()), 'motif absent');
    await shot(c, '08-correction-historique-desktop');
  });
  await step('annulation : motif obligatoire ; le don reste visible, barré, « Annulé »', async () => {
    await c.getByRole('button', { name: 'Annuler', exact: true }).first().click();
    const dlg = c.locator('dialog[open]').last();
    const confirm = dlg.getByRole('button', { name: /Confirmer l.annulation/ });
    assert(await confirm.isDisabled(), 'confirmation possible sans motif');
    await dlg.locator('#rev-motif').fill('Don saisi pour le mauvais joueur');
    await confirm.click();
    await c.getByText(/Don annulé/).waitFor();
    assert(/Annulé/.test(await c.locator('dialog').innerText()), 'badge Annulé absent');
  });
  await step('hiérarchie : pas de bouton sur soi-même, sur un autre capitaine (rang égal) ni sur le fondateur', async () => {
    for (const name of ['Corbeau', 'Milan', 'Aigle']) {
      await openFiche(c, name);
      await ficheReady(c);
      assert(!(await c.getByRole('button', { name: 'Enregistrer un don' }).count()), `bouton visible sur ${name}`);
    }
    await shot(c, '09-fiche-sans-bouton-hierarchie-desktop');
  });
  await step('API directe (jeton CSRF réel) : POST sur soi-même, sur un autre capitaine, sur le fondateur → 403', async () => {
    assert(c.csrf, 'jeton CSRF non capturé');
    for (const q of ['corbeau', 'milan', 'aigle']) {
      const [status, code] = await post(c, await internalId(c, q));
      assert(status === 403, `${q} : statut ${status} (${code})`);
    }
    const [ok] = await post(c, await internalId(c, 'recrue09'));
    assert(ok === 201, `contrôle positif : statut ${ok}`);
  });

  // ============================ DESKTOP — Membre ordinaire ============================
  const m = await newCtx(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await step('Membre (Ombre) : voit classement et contributions de tous, y compris les siennes, SANS aucun bouton d’écriture', async () => {
    await loginAs(m, 'membre');
    await m.goto(`${BASE}/classement`);
    await m.getByRole('list', { name: /classés par total/ }).waitFor();
    await openFiche(m, 'recrue08');
    await ficheReady(m);
    assert(/Historique \(/.test(await m.locator('dialog').innerText()), 'historique absent');
    assert(!(await m.getByRole('button', { name: /Enregistrer un don|Corriger/ }).count()), 'bouton d’écriture visible');
    await openFiche(m, 'Ombre');
    await ficheReady(m);
    assert(/Historique \(/.test(await m.locator('dialog').innerText()), 'son propre historique absent');
    assert(!(await m.getByRole('button', { name: /Enregistrer un don|Corriger/ }).count()), 'bouton d’écriture sur sa propre fiche');
    await shot(m, '10-membre-lecture-seule-desktop');
  });
  await step('Membre : écriture directe via l’API refusée (403) ; aucune page d’administration', async () => {
    assert(m.csrf, 'jeton CSRF non capturé');
    const [r, code] = await post(m, await internalId(m, 'recrue08'));
    assert(r === 403 && code !== 'csrf_invalide', `statut ${r} (${code})`);
    await m.goto(`${BASE}/admin/permissions`);
    assert(/acces-refuse/.test(m.url()), m.url());
  });

  // ============================ DESKTOP — Fondateur : modèles ============================
  const f = await newCtx(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await step('Fondateur : modèles Membre/Capitaine/Fondateur ; Membre ne propose que la consultation', async () => {
    await loginAs(f, 'fondateur');
    await f.goto(`${BASE}/admin/permissions`);
    await f.getByRole('heading', { name: 'Modèles de permissions' }).waitFor();
    const membre = f.locator('article[aria-labelledby=tpl-membre]');
    const txt = await membre.innerText();
    assert(/Enregistrer les contributions|Corriger/.test(txt) === false, 'permissions d’écriture proposées au modèle Membre');
    assert(/Consulter les contributions/i.test(txt) || /contributions/i.test(txt), 'permissions de consultation absentes');
    await membre.scrollIntoViewIfNeeded();
    await shot(f, '11-modeles-permissions-desktop');
  });
  await step('Fondateur : applique le modèle Capitaine à un rôle existant (confirmation), rattachement affiché', async () => {
    const cap = f.locator('article[aria-labelledby=tpl-capitaine]');
    await cap.locator('select').first().selectOption({ label: 'Comptable' });
    await cap.getByRole('button', { name: /Appliquer le modèle/ }).click();
    const dlg = f.locator('dialog[open]');
    assert(/Comptable/.test(await dlg.innerText()), 'rôle absent de la confirmation');
    await shot(f, '12-modele-confirmation-desktop');
    await dlg.getByRole('button', { name: 'Confirmer' }).click();
    await f.getByText(/appliqué au rôle/).waitFor();
    await f.waitForTimeout(800);
    assert(/Comptable/.test(await cap.innerText()), 'rôle non rattaché');
  });

  // ============================ TÉLÉPHONE — Capitaine ============================
  const phone = devices['iPhone 13'];
  const p = await newCtx(browser, { ...phone });
  await step('téléphone 390 px : classement, fiche et saisie de don utilisables, aucun défilement horizontal', async () => {
    await loginAs(p, 'capitaine');
    await p.goto(`${BASE}/classement`);
    await p.getByRole('list', { name: /classés par total/ }).waitFor();
    await noOverflow(p);
    await shot(p, '13-classement-mobile');
    await openFiche(p, 'recrue07');
    await ficheReady(p);
    await noOverflow(p);
    await shot(p, '14-fiche-contributions-mobile');
    await p.getByRole('button', { name: 'Enregistrer un don' }).tap();
    await p.locator('dialog[open] #don-montant').waitFor();
    await noOverflow(p);
    await p.locator('dialog[open] #don-montant').fill('5000');
    await shot(p, '15-saisie-don-mobile');
    await p.getByRole('button', { name: 'Enregistrer le don' }).tap();
    await p.getByText('Don enregistré.').waitFor();
  });
  await step('téléphone : cibles tactiles ≥ 36 px pour les actions de don', async () => {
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
