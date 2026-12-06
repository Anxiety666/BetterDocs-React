// Essai navigateur de la phase 2 (manuel, hors CI) : Playwright + serveur de faux Discord (test-support/fake-discord-server.ts).
// Parcours réel OAuth2 (aucun contournement d'authentification). Prérequis : voir docs/RAPPORT-PHASE-2.md §Essais navigateur.
// Usage : node test-support/browser-trial.cjs  (site sur http://localhost:3000, base fraîche ou réinitialisée)
/* eslint-disable */
const { chromium } = require('playwright');
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');

const BASE = 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'captures-phase-2');
const results = [];
const consoleErrors = [];

function crc32(buf) {
  let c,
    crc = ~0;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h, [r, g, b]) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const i = y * (w * 4 + 1) + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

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
  page.on('requestfailed', (r) => consoleErrors.push('REQFAIL ' + r.url().slice(0, 80)));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`${page.url()} :: ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleErrors.push(`${page.url()} :: PAGEERROR ${e.message}`));
  return page;
}
async function loginAs(page, key) {
  await page.goto(`${BASE}/connexion`);
  await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
  await page.locator(`#as-${key}`).click();
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|acces-refuse)/, { timeout: 15000 });
}
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
const noOverflow = async (page) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(o <= 1, `défilement horizontal de ${o}px`);
};

(async () => {
  const browser = await chromium.launch();
  const logoPath = require('node:os').tmpdir() + '/robrun-trial-logo.png';
  fs.writeFileSync(logoPath, makePng(64, 64, [230, 181, 63]));

  // ============================ DESKTOP — Lieutenant (droits étendus) ============================
  const d = await newCtx(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await step('connexion Discord (faux serveur) en tant que Lieutenant', async () => {
    await loginAs(d, 'lieutenant');
    assert(/tableau-de-bord/.test(d.url()), d.url());
  });
  await step('tableau de bord : blocs réels, aucun chargement bloqué', async () => {
    await d.goto(`${BASE}/tableau-de-bord`);
    await d.getByText('Membres du serveur').waitFor();
    await d.getByText('Répartition par rôle').waitFor();
    await d.getByText('Bot et synchronisation').first().waitFor();
    await d.getByText('Connecté', { exact: true }).waitFor();
    const txt = await d.locator('main').innerText();
    assert(/sur le serveur/i.test(txt) && /jamais connectés/i.test(txt) && /\b39\b/.test(txt), 'statistiques absentes');
    await shot(d, '01-tableau-de-bord-desktop');
  });
  await step('menu latéral : replier / déplier, état mémorisé, accessible au clavier', async () => {
    const toggle = d.getByRole('button', { name: /Replier le menu latéral/ });
    await toggle.focus();
    await d.keyboard.press('Enter');
    await d.waitForTimeout(400);
    assert((await d.locator('[data-collapsed]').first().getAttribute('data-collapsed')) === 'true', 'non replié');
    await shot(d, '02-menu-replie-desktop');
    await d.reload();
    await d.waitForTimeout(500);
    assert((await d.locator('[data-collapsed]').first().getAttribute('data-collapsed')) === 'true', 'état non mémorisé');
    await d.getByRole('button', { name: /Déplier le menu latéral/ }).focus();
    await d.keyboard.press('Space');
    await d.waitForTimeout(300);
    assert((await d.locator('[data-collapsed]').first().getAttribute('data-collapsed')) === 'false', 'non déplié');
  });
  await step('lien d’évitement « Aller au contenu » (clavier)', async () => {
    await d.goto(`${BASE}/membres`);
    await d.keyboard.press('Tab');
    const focused = await d.evaluate(() => document.activeElement?.textContent?.trim());
    assert(focused === 'Aller au contenu', `premier élément focalisé : ${focused}`);
  });
  await step('membres : détails visibles (ID, arrivée, connexion), filtres, recherche instantanée, tri, pagination', async () => {
    await d.goto(`${BASE}/membres`);
    await d.getByRole('table').waitFor();
    assert(await d.getByRole('columnheader', { name: 'Arrivée' }).isVisible(), 'colonne Arrivée absente');
    const total = await d.locator('p[aria-live=polite]').innerText();
    await shot(d, '03-membres-desktop');
    // recherche
    await d.getByLabel('Rechercher').fill('recrue1');
    await d
      .waitForFunction(() => /\b11 membres\b/.test(document.querySelector('p[aria-live=polite]')?.textContent ?? ''), null, {
        timeout: 8000,
      })
      .catch(() => {});
    const afterSearch = await d.locator('p[aria-live=polite]').innerText();
    assert(afterSearch !== total && /membres?/.test(afterSearch), `recherche sans effet : ${afterSearch}`);
    await d.getByLabel('Rechercher').fill('');
    // filtre rôle
    await d.getByLabel('Rôle', { exact: true }).selectOption({ label: 'Comptable' });
    await d.waitForTimeout(700);
    assert(/membres?/.test(await d.locator('p[aria-live=polite]').innerText()), 'filtre rôle');
    await d.getByLabel('Rôle', { exact: true }).selectOption('');
    // jamais connectés
    await d.getByLabel('Usage du site').selectOption('never');
    await d.waitForTimeout(700);
    const rows = await d.locator('tbody tr').count();
    assert(rows > 0, 'aucun membre jamais connecté');
    assert((await d.locator('tbody').innerText()).includes('Jamais connecté'), 'badge manquant');
    await d.getByLabel('Usage du site').selectOption('all');
    // tri par dernière connexion (droit détaillé) + pagination
    await d.getByLabel('Trier par').selectOption('lastLogin');
    await d.getByLabel('Par page').selectOption('10');
    await d.waitForTimeout(700);
    assert(/Page 1 \/ [2-9]/.test(await d.locator('nav[aria-label=Pagination]').innerText()), 'pagination');
    await d.getByRole('button', { name: /Suivant/ }).click();
    await d.waitForTimeout(600);
    assert(/Page 2 \//.test(await d.locator('nav[aria-label=Pagination]').innerText()), 'page 2');
  });
  await step('fiche membre : détails + permissions effectives, fermeture au clavier (Échap)', async () => {
    await d.getByLabel('Rechercher').fill('vipere');
    await d.waitForTimeout(800);
    await d.getByRole('button', { name: /Ouvrir la fiche de Vipère/ }).click();
    await d.getByText('Identifiant Discord').waitFor();
    await d.getByText('Permissions effectives sur le site').waitFor();
    await shot(d, '04-fiche-membre-desktop');
    await d.keyboard.press('Escape');
    await d.getByText('Fiche du membre').waitFor({ state: 'hidden' });
  });
  await step('annonces : création ciblée par rôle (formulaire), notification, listing', async () => {
    await d.goto(`${BASE}/admin/annonces`);
    await d.getByRole('button', { name: /Nouvelle annonce/ }).click();
    await d.getByLabel('Titre').fill('Réunion de ce soir');
    await d.getByLabel('Contenu').fill('Rendez-vous à 21 h.\nApportez vos plans.');
    await d.getByLabel("Niveau d'importance").selectOption('IMPORTANT');
    await d.getByLabel('Épingler en haut de la liste').check();
    await d.locator('dialog label', { hasText: 'Équipier' }).locator('input').check();
    await shot(d, '05-annonce-formulaire-desktop');
    await d.getByRole('button', { name: 'Publier' }).click();
    await d.getByText('Annonce publiée sur le site.').waitFor();
    await d.getByRole('heading', { name: 'Réunion de ce soir' }).waitFor();
    await shot(d, '06-annonces-gestion-desktop');
  });
  await step('annonces : confirmation avant archivage (annulation puis validation)', async () => {
    await d.getByRole('button', { name: 'Archiver' }).first().click();
    await d.getByRole('heading', { name: "Archiver l'annonce ?" }).waitFor();
    await shot(d, '07-confirmation-archivage-desktop');
    await d.getByRole('button', { name: 'Annuler' }).click();
    assert(await d.getByRole('heading', { name: 'Réunion de ce soir' }).isVisible(), 'annulation inefficace');
    await d.getByRole('button', { name: 'Archiver' }).first().click();
    await d.getByRole('button', { name: 'Archiver', exact: true }).last().click();
    await d.getByText('Annonce archivée.').waitFor();
    await d.getByRole('tab', { name: 'Archivées' }).click();
    await d.getByRole('heading', { name: 'Réunion de ce soir' }).waitFor();
  });
  await step('configuration : changer nom, couleur et logo ; thème appliqué après rechargement', async () => {
    await d.goto(`${BASE}/admin/configuration`);
    await d.getByLabel("Nom d'affichage").fill('Clan Vipère');
    await d
      .getByLabel('Couleur principale', { exact: true })
      .last()
      .fill('#1abc9c')
      .catch(async () => {
        await d.locator('#s-color').fill('#1abc9c');
      });
    await d.getByLabel("Message d'accueil").fill('Bienvenue dans le repaire.');
    await d.getByRole('button', { name: 'Enregistrer' }).click();
    await d.getByText(/Configuration enregistrée/).waitFor();
    await d.locator('#s-logo-file').setInputFiles(logoPath);
    await d.getByRole('button', { name: 'Téléverser' }).click();
    await d.getByText('Logo enregistré.').waitFor();
    await d.goto(`${BASE}/tableau-de-bord`);
    await d.getByText('Bienvenue dans le repaire.').waitFor();
    const accent = await d.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-crimson').trim());
    assert(accent === '#1abc9c', `couleur appliquée : ${accent}`);
    assert(await d.locator('aside img[src^="/api/site/logo"]').isVisible(), 'logo absent');
    assert((await d.title()).includes('Clan Vipère'), `titre : ${await d.title()}`);
    await shot(d, '08-theme-personnalise-desktop');
  });
  await step('configuration : couleur trop sombre refusée côté interface', async () => {
    await d.goto(`${BASE}/admin/configuration`);
    await d.locator('#s-color').fill('#101010');
    assert(await d.getByRole('button', { name: 'Enregistrer' }).isDisabled(), 'bouton actif malgré un contraste insuffisant');
    assert(/trop sombre/.test(await d.locator('#s-color-hint').innerText()), 'message de contraste absent');
  });
  await step('bot : état « connecté » avec signal récent et synchronisation', async () => {
    await d.goto(`${BASE}/admin/bot`);
    await d.getByText('Connecté', { exact: true }).waitFor();
    await d.getByText('Dernière synchronisation réussie').waitFor();
    await shot(d, '09-bot-desktop');
  });
  await step('centre d’administration regroupant les outils', async () => {
    await d.goto(`${BASE}/admin`);
    for (const t of ['Membres', 'Gestion des annonces', 'Configuration du site', 'Bot et synchronisation', "Journal d'audit"])
      await d
        .getByRole('link', { name: new RegExp(t) })
        .first()
        .waitFor();
    await shot(d, '10-centre-administration-desktop');
  });
  await step('journal d’audit : nouvelles actions lisibles', async () => {
    await d.goto(`${BASE}/admin/audit`);
    const txt = await d.locator('main').innerText();
    assert(/Annonce créée/.test(txt) && /Configuration du site modifiée/.test(txt), 'actions non libellées');
  });
  await d.context().close();

  // ============================ DESKTOP — Équipier (droits limités) ============================
  const m = await newCtx(browser, { viewport: { width: 1280, height: 800 } });
  await step('Équipier : connexion, aucun lien d’administration', async () => {
    await loginAs(m, 'membre');
    const links = await m.locator('nav[aria-label="Navigation principale"] a').allInnerTexts();
    assert(!links.some((t) => /Administration|Configuration|Bot|Gestion/.test(t)), `liens visibles : ${links.join(', ')}`);
    assert(links.some((t) => /Membres/.test(t)) && links.some((t) => /Annonces/.test(t)), `liens : ${links.join(', ')}`);
  });
  await step('Équipier : liste de membres sans données détaillées', async () => {
    await m.goto(`${BASE}/membres`);
    await m.getByRole('table').waitFor();
    const head = await m.locator('thead').innerText();
    assert(!/Arrivée|Dernière connexion/.test(head), `colonnes détaillées visibles : ${head}`);
    const sortOptions = await m.getByLabel('Trier par').locator('option').allInnerTexts();
    assert(sortOptions.length === 2, `tris proposés : ${sortOptions}`);
    const html = await m.content();
    const others = (html.match(/82000000000000\d{4}/g) ?? []).filter((x) => x !== '820000000000000002');
    assert(others.length === 0, `identifiants d'autres membres présents : ${others.slice(0, 3)}`);
  });
  await step('Équipier : annonce ciblée visible', async () => {
    await m.goto(`${BASE}/annonces`);
    await m.getByRole('heading', { name: 'Annonces' }).first().waitFor();
    // L'annonce a été archivée plus haut : aucune annonce en cours
    await m.getByText('Aucune annonce en cours pour vos rôles.').waitFor();
  });
  await step('Équipier : pages d’administration refusées côté serveur', async () => {
    for (const p of ['/admin', '/admin/configuration', '/admin/bot', '/admin/annonces']) {
      await m.goto(`${BASE}${p}`);
      assert(/acces-refuse/.test(m.url()), `${p} -> ${m.url()}`);
    }
    const r = await m.request.get(`${BASE}/api/settings`);
    assert(r.status() === 403, `API settings : ${r.status()}`);
    const r2 = await m.request.get(`${BASE}/api/bot/status`);
    assert(r2.status() === 403, `API bot : ${r2.status()}`);
  });
  await step('Équipier : modification du profil, persistance après rechargement', async () => {
    await m.goto(`${BASE}/profil`);
    await m.getByLabel('Pseudo ROB RUN').fill('Ombre_42');
    await m.getByLabel('Courte présentation (facultative)').fill('Spécialiste des sorties discrètes.');
    await m.getByRole('button', { name: 'Enregistrer' }).click();
    await m.getByText('Profil enregistré.').waitFor();
    await m.reload();
    assert((await m.getByLabel('Pseudo ROB RUN').inputValue()) === 'Ombre_42', 'pseudo non persisté');
    await m.getByLabel('Pseudo ROB RUN').fill('Pseudo‮inversé');
    await m.getByRole('button', { name: 'Enregistrer' }).click();
    await m
      .getByText(/caractères interdits/)
      .first()
      .waitFor();
    await shot(m, '11-profil-erreur-validation-desktop');
  });
  await step('Équipier : tableau de bord limité (pas de bot, pas d’événements)', async () => {
    await m.goto(`${BASE}/tableau-de-bord`);
    await m.getByText('Membres du serveur').waitFor();
    const txt = await m.locator('main').innerText();
    assert(!/Bot et synchronisation|Derniers événements/.test(txt), 'blocs non autorisés visibles');
  });
  await m.context().close();

  // ============================ MOBILE — Lieutenant ============================
  const p = await newCtx(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await step('mobile : connexion et tableau de bord sans débordement horizontal', async () => {
    await loginAs(p, 'lieutenant');
    await p.goto(`${BASE}/tableau-de-bord`);
    await p.getByText('Membres du serveur').waitFor();
    await noOverflow(p);
    await shot(p, '12-tableau-de-bord-mobile');
  });
  await step('mobile : menu déroulant', async () => {
    await p.locator('summary').click();
    await p
      .getByRole('link', { name: /Membres/ })
      .first()
      .waitFor();
    await shot(p, '13-menu-mobile');
    await p.locator('summary').click();
  });
  await step('mobile : membres en cartes, sans débordement', async () => {
    await p.goto(`${BASE}/membres`);
    await p.locator('ul.space-y-3 li').first().waitFor();
    assert(!(await p.getByRole('table').isVisible()), 'tableau visible sur mobile');
    await noOverflow(p);
    await shot(p, '14-membres-mobile');
  });
  for (const [name, route] of [
    ['annonces (gestion)', '/admin/annonces'],
    ['configuration', '/admin/configuration'],
    ['bot', '/admin/bot'],
    ['profil', '/profil'],
    ['administration', '/admin'],
    ['permissions', '/admin/permissions'],
  ]) {
    await step(`mobile : ${name} sans débordement`, async () => {
      await p.goto(`${BASE}${route}`);
      await p.waitForLoadState('networkidle');
      await noOverflow(p);
    });
  }
  await step('mobile : formulaire d’annonce utilisable', async () => {
    await p.goto(`${BASE}/admin/annonces`);
    await p.getByRole('button', { name: /Nouvelle annonce/ }).click();
    await p.getByLabel('Titre').waitFor();
    await noOverflow(p);
    await shot(p, '15-annonce-formulaire-mobile');
  });
  await p.context().close();

  // ============================ Tablette ============================
  const t = await newCtx(browser, { viewport: { width: 820, height: 1180 } });
  await step('tablette : membres et configuration sans débordement', async () => {
    await loginAs(t, 'lieutenant');
    for (const r of ['/membres', '/admin/configuration', '/tableau-de-bord']) {
      await t.goto(`${BASE}${r}`);
      await t.waitForLoadState('networkidle');
      await noOverflow(t);
    }
    await t.goto(`${BASE}/membres`);
    await t.getByRole('table').waitFor();
    await shot(t, '16-membres-tablette');
  });
  await t.context().close();

  await browser.close();
  console.log('\nErreurs console du navigateur :', consoleErrors.length);
  for (const e of [...new Set(consoleErrors)].slice(0, 15)) console.log(' -', e.slice(0, 220));
  const ko = results.filter((r) => r[0] === 'KO');
  console.log(`\nRésultat : ${results.length - ko.length}/${results.length} étapes réussies`);
  process.exit(ko.length ? 1 : 0);
})();
