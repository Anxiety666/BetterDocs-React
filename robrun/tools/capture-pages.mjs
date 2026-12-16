#!/usr/bin/env node
// Captures de pages (première hauteur d'écran et page entière) sur ordinateur, iPhone SE et Pixel 7.
//   node capture-pages.mjs --out=reports/xp/avant [--base=http://localhost:3000] [--only=accueil,strategy] [--devices=pc,se,p7] [--full]
// Serveur de DÉMONSTRATION uniquement (faux Discord, base « test »). Pour le build de production :
//   --base=http://localhost:3100 --auth=minted (session de membre ordinaire minée, variables MINT_DB_PASSWORD et MINT_SESSION_SECRET).
// Délai maximal par page (60 s) ; une page en échec est notée et l'on continue ; journal exploitable (capture.log.json).
import fs from 'node:fs';
import path from 'node:path';
import { launch, newContext, login, settle, DEVICE_LABEL } from './lib/session.mjs';
import { PAGES, PUBLIC_PAGES } from './lib/pages.mjs';
import { resolvePath } from './lib/session.mjs';
import { mintSession } from './lib/prod-session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const flag = (n) => process.argv.includes(`--${n}`);
const OUT = path.resolve(arg('out', 'reports/xp/captures'));
const BASE = arg('base', 'http://localhost:3000');
const ONLY = arg('only', '') ? arg('only', '').split(',') : null;
const DEVICES = arg('devices', 'pc,se,p7').split(',');
const MINTED = arg('auth', '') === 'minted';
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error('--base : localhost uniquement');
process.env.BASE = BASE;
fs.mkdirSync(OUT, { recursive: true });

const list = [...PUBLIC_PAGES, ...PAGES].filter(([, , n]) => !ONLY || ONLY.includes(n));
const browser = await launch();
const log = [];
let mint = null;
for (const dev of DEVICES) {
  const byRole = new Map();
  for (const [role, p, name] of list) {
    if (!byRole.has(role)) byRole.set(role, []);
    byRole.get(role).push([p, name]);
  }
  for (const [role, pages] of byRole) {
    const ctx = await newContext(browser, dev, { reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    try {
      if (role && MINTED) {
        mint?.stop();
        mint = mintSession({
          conn: {
            host: 'localhost',
            port: 5432,
            user: 'robrun_app',
            password: process.env.MINT_DB_PASSWORD ?? '',
            db: arg('db', 'robrun_ui127_test'),
          },
          secret: process.env.MINT_SESSION_SECRET ?? '',
          userId: process.env.DEMO_MEMBER_ID || 'cmxmxt6q500057d7qs6sk45ef',
        });
        await ctx.addCookies([
          { name: '__Host-rr_session', value: mint.token, domain: 'localhost', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' },
        ]);
      } else if (role) await login(page, role);
    } catch (e) {
      log.push({ device: dev, role, cause: `connexion : ${String(e.message).split('\n')[0]}` });
      await ctx.close();
      continue;
    }
    for (const [raw, name] of pages) {
      const p = await resolvePath(page, raw);
      try {
        await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 60000 });
        await settle(page);
        const file = path.join(OUT, `${name}-${dev}.png`);
        await page.screenshot({ path: file, fullPage: flag('full') });
        log.push({ device: dev, page: name, ok: true, file: path.relative(process.cwd(), file) });
        console.log('ok', DEVICE_LABEL[dev].padEnd(11), name);
      } catch (e) {
        log.push({ device: dev, page: name, ok: false, cause: String(e.message).split('\n')[0].slice(0, 160) });
        console.log('ÉCHEC', DEVICE_LABEL[dev], name, String(e.message).split('\n')[0].slice(0, 100));
      }
    }
    await ctx.close();
  }
}
mint?.stop();
await browser.close();
fs.writeFileSync(path.join(OUT, 'capture.log.json'), JSON.stringify(log, null, 2));
