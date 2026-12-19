#!/usr/bin/env node
// Captures EL ZOBIUM IDENTITY : six profils fictifs (atelier, collection, carte PNG exportée), ordinateur + iPhone SE + Pixel 7.
//   node capture-identity.mjs --out=reports/identity/apres [--login-only] [--base=http://localhost:3000]
// Serveur de DÉMONSTRATION uniquement (faux Discord, base « test »). Rien n'est modifié : lecture et exports locaux.
import fs from 'node:fs';
import path from 'node:path';
import { launch, newContext, login, settle } from './lib/session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const OUT = path.resolve(arg('out', 'reports/identity/apres'));
const LOGIN_ONLY = process.argv.includes('--login-only');
process.env.BASE = arg('base', 'http://localhost:3000');
const BASE = process.env.BASE;
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error('--base : localhost uniquement');
fs.mkdirSync(OUT, { recursive: true });

export const PERSONAS = [
  ['nouvelle-recrue', 'recruecapitaine'],
  ['joueur-occasionnel', 'lieutenant'],
  ['joueur-actif', 'admin'],
  ['veteran', 'capitaine2'],
  ['specialiste-operations', 'capitaine'],
  ['membre-legendaire', 'membre'],
];
const VUES = [
  ['atelier', '/profil/atelier'],
  ['collection', '/profil/atelier?vue=collection'],
  ['exporter', '/profil/atelier?vue=exporter'],
  ['ma-fiche', '/profil'],
];
const browser = await launch();
const log = [];
for (const dev of LOGIN_ONLY ? ['pc'] : ['pc', 'se', 'p7']) {
  for (const [slug, role] of PERSONAS) {
    const ctx = await newContext(browser, dev, { reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    try {
      await login(page, role);
      if (LOGIN_ONLY) continue;
      for (const [vue, p] of VUES) {
        try {
          await page.goto(`${BASE}${p}`);
          await settle(page);
          await page.screenshot({ path: path.join(OUT, `${slug}-${vue}-${dev}.png`), fullPage: false });
          log.push({ slug, vue, dev, ok: true });
        } catch (e) {
          log.push({ slug, vue, dev, ok: false, error: String(e).slice(0, 200) });
        }
      }
      if (dev === 'pc') {
        // Carte de joueur PNG réellement exportée par l'API (vue publique, 1080×600).
        const r = await page.request.get(`${BASE}/api/identity/card?download=1`);
        if (r.ok()) fs.writeFileSync(path.join(OUT, `${slug}-carte.png`), await r.body());
        log.push({ slug, vue: 'carte-png', status: r.status() });
      }
    } catch (e) {
      log.push({ slug, dev, ok: false, error: String(e).slice(0, 200) });
    }
    await ctx.close();
  }
}
// Même fiche (Membre légendaire) vue AVEC puis SANS permission financière : le niveau et les titres financiers diffèrent.
const legId = arg('legendaire-id', '');
if (legId) {
  for (const [suffixe, role] of [
    ['avec-finance', 'capitaine'],
    ['sans-finance', 'lieutenant'],
  ]) {
    for (const dev of ['pc', 'se']) {
      const ctx = await newContext(browser, dev, { reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      try {
        await login(page, role);
        await page.goto(`${BASE}/membres/${legId}`);
        await settle(page);
        await page.screenshot({ path: path.join(OUT, `fiche-legendaire-${suffixe}-${dev}.png`), fullPage: dev === 'pc' });
        log.push({ vue: `fiche-${suffixe}`, dev, ok: true });
      } catch (e) {
        log.push({ vue: `fiche-${suffixe}`, dev, ok: false, error: String(e).slice(0, 200) });
      }
      await ctx.close();
    }
  }
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'capture.log.json'), JSON.stringify(log, null, 1));
console.log(log.filter((l) => l.ok === false || (l.status && l.status !== 200)).length, 'échec(s) sur', log.length);
