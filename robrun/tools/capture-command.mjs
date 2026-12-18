#!/usr/bin/env node
// Captures du COMMAND CENTER (phase 13.4) : tous les onglets, l'opération, l'assistant, les réglages ; ordinateur, iPhone SE, Pixel 7.
//   node tools/capture-command.mjs --out=reports/command/passe1 [--devices=pc,se,p7] [--base=http://localhost:3000]
// Serveur de DÉMONSTRATION uniquement (faux Discord, base « test », jeu `npm run command:demo`).
import fs from 'node:fs';
import path from 'node:path';
import { launch, newContext, login, settle } from './lib/session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const OUT = path.resolve(arg('out', 'reports/command/captures'));
const BASE = arg('base', 'http://localhost:3000');
const DEVICES = arg('devices', 'pc,se,p7').split(',');
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error('--base : localhost uniquement');
process.env.BASE = BASE;
fs.mkdirSync(OUT, { recursive: true });

const SCREENS = [
  ['/commandement', 'centre'],
  ['/commandement?vue=preparation', 'preparation'],
  ['/commandement?vue=calendrier', 'calendrier'],
  ['/commandement?vue=disponibilites', 'disponibilites'],
  ['/commandement?vue=escouades', 'escouades'],
  ['/commandement?vue=missions', 'missions'],
  ['/commandement?vue=wipe', 'wipe'],
  ['/commandement/nouvelle', 'nouvelle'],
  ['/admin/commandement', 'reglages'],
  ['/tableau-de-bord', 'accueil'],
  ['/operations', 'operations'],
];

const browser = await launch();
const log = [];
for (const dev of DEVICES) {
  const ctx = await newContext(browser, dev, { reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await login(page, 'proprio');
  // première opération listée → page d'opération
  const screens = [...SCREENS];
  try {
    await page.goto(`${BASE}/commandement`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    const href = await page.locator('a[href^="/commandement/operations/"]').first().getAttribute('href');
    if (href) screens.push([href, 'operation']);
  } catch (e) {
    log.push({ dev, name: 'operation-lien', error: String(e).slice(0, 160) });
  }
  for (const [p, name] of screens) {
    try {
      await page.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await settle(page);
      await page.screenshot({ path: path.join(OUT, `${name}-${dev}.png`), fullPage: true });
      log.push({ dev, name, ok: true });
    } catch (e) {
      log.push({ dev, name, error: String(e).slice(0, 160) });
    }
  }
  if (errors.length) log.push({ dev, pageErrors: errors });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'capture.log.json'), JSON.stringify(log, null, 2));
console.log(
  log.filter((l) => !l.ok).length
    ? JSON.stringify(
        log.filter((l) => !l.ok),
        null,
        1,
      )
    : 'toutes les captures sont faites',
);
