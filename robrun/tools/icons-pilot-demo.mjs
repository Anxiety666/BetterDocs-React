#!/usr/bin/env node
// Démonstration ISOLÉE des icônes premium d'essai (phase 13.2.2) : aucune modification du site ni de la base.
//   node icons-pilot-demo.mjs --icons=<dossier des icônes détourées> --out=<dossier> [--base=http://localhost:3000]
// Les images sont servies par interception réseau du navigateur (jamais copiées dans apps/web/public) et injectées dans le DOM
// par un script d'initialisation du navigateur : le dépôt et le site restent strictement inchangés. SERVEUR DE DÉMONSTRATION SEULEMENT.
import fs from 'node:fs';
import path from 'node:path';
import { launch, newContext, login, settle } from './lib/session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const ICONS = path.resolve(arg('icons', ''));
const OUT = path.resolve(arg('out', 'reports/icons-pilot'));
const BASE = arg('base', 'http://localhost:3000');
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error('--base : localhost uniquement');
process.env.BASE = BASE;
fs.mkdirSync(OUT, { recursive: true });

// Les neuf icônes d'essai : route → nom de fichier. Les autres entrées du menu gardent leurs icônes filaires (pas de surcharge visuelle).
const MAP = {
  '/tableau-de-bord': 'hq',
  '/encyclopedie': 'encyclopedie',
  '/academie': 'academie',
  '/strategie': 'strategy',
  '/live': 'live',
  '/zobium-intelligence': 'intelligence',
  '/banque': 'banque',
  '/operations': 'operations',
  '/classement': 'trophee',
};

const INJECT = `(${function injector(map) {
  const img = (name, cls, size) => {
    const i = document.createElement('img');
    i.src = '/__pilote/' + name + '-' + (size > 64 ? 256 : 128) + '.webp';
    i.alt = '';
    i.setAttribute('aria-hidden', 'true');
    i.dataset.pilote = '1';
    i.className = cls;
    i.style.cssText = 'width:' + size + 'px;height:' + size + 'px;object-fit:contain;flex:none';
    return i;
  };
  const run = () => {
    // 1. menu (barre latérale et feuille mobile) : remplace seulement l'icône des neuf entrées
    document.querySelectorAll('a.nav-link').forEach((a) => {
      const name = map[a.getAttribute('href')];
      const slot = a.querySelector('.nav-ico');
      if (!name || !slot || slot.dataset.pilote) return;
      slot.dataset.pilote = '1';
      slot.replaceChildren(img(name, 'pilote-nav', 28));
    });
    // 2. barre d'onglets mobile
    document.querySelectorAll('nav[aria-label] a[href]').forEach((a) => {
      const name = map[a.getAttribute('href')];
      const svg = a.querySelector('svg');
      if (!name || !svg || a.dataset.pilote || a.classList.contains('nav-link')) return;
      a.dataset.pilote = '1';
      svg.replaceWith(img(name, 'pilote-tab', 26));
    });
    // 3. grandes cartes cliquables (accueil, univers) : icône de 72 px en haut à droite, sans toucher au texte
    document.querySelectorAll('main a[href]').forEach((a) => {
      const name = map[a.getAttribute('href')];
      if (!name || a.dataset.pilote) return;
      const r = a.getBoundingClientRect();
      if (r.width < 150 || r.height < 70) return;
      a.dataset.pilote = '1';
      if (getComputedStyle(a).position === 'static') a.style.position = 'relative';
      const i = img(name, 'pilote-card', r.width < 260 ? 56 : 80);
      i.style.cssText += ';position:absolute;top:10px;right:10px;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45));pointer-events:none';
      a.appendChild(i);
    });
    // 4. titre de page : icône de la page courante à gauche du h1
    const h1 = document.querySelector('main h1');
    const name = map[location.pathname];
    if (h1 && name && !h1.dataset.pilote) {
      h1.dataset.pilote = '1';
      const i = img(name, 'pilote-title', 64);
      i.style.cssText += ';margin-right:14px;vertical-align:middle;display:inline-block;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45))';
      h1.prepend(i);
    }
    // 5. bouton « Envoyer » de l'assistant : petite icône d'intelligence
    document.querySelectorAll('button').forEach((b) => {
      if (b.dataset.pilote || b.textContent?.trim() !== 'Envoyer') return;
      b.dataset.pilote = '1';
      const i = img('intelligence', 'pilote-btn', 22);
      i.style.cssText += ';margin-right:8px;vertical-align:middle;display:inline-block';
      b.prepend(i);
    });
  };
  new MutationObserver(run).observe(document, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', run);
  setInterval(run, 600);
}.toString()})(${JSON.stringify(MAP)});`;

async function withIcons(ctx) {
  await ctx.route('**/__pilote/*.webp', (route) => {
    const f = path.join(ICONS, path.basename(new URL(route.request().url()).pathname));
    return fs.existsSync(f) ? route.fulfill({ path: f, contentType: 'image/webp' }) : route.fulfill({ status: 404 });
  });
  await ctx.addInitScript(INJECT);
}

const PAGES = [
  ['accueil', '/tableau-de-bord'],
  ['encyclopedie', '/encyclopedie'],
  ['academie', '/academie'],
  ['strategy', '/strategie'],
  ['live', '/live'],
  ['assistant', '/zobium-intelligence'],
  ['banque', '/banque'],
  ['operations', '/operations'],
  ['classement', '/classement'],
];

const browser = await launch();
const results = [];
for (const dev of ['pc', 'p7']) {
  const ctx = await newContext(browser, dev);
  await withIcons(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  await login(page, 'proprio');
  for (const [name, p] of PAGES) {
    await page.goto(`${BASE}${p}`, { waitUntil: 'load' });
    await settle(page);
    await page.waitForTimeout(1200); // laisse l'injecteur travailler
    const n = await page.locator('img[data-pilote]').count();
    await page.screenshot({ path: path.join(OUT, `${name}-${dev}.png`), fullPage: false });
    results.push({ page: name, device: dev, injectedIcons: n });
    console.log(name, dev, 'icônes injectées :', n);
  }
  if (dev === 'p7') {
    // feuille « Menu » ouverte sur téléphone
    await page.goto(`${BASE}/tableau-de-bord`, { waitUntil: 'load' });
    await settle(page);
    const menu = page.getByRole('button', { name: /^Menu/ }).first();
    if (await menu.count()) {
      await menu.click();
      await page.waitForTimeout(1200);
      await page.screenshot({ path: path.join(OUT, `menu-feuille-${dev}.png`) });
    }
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'resultats.json'), JSON.stringify(results, null, 2));
