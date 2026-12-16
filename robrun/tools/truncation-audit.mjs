#!/usr/bin/env node
// Audit des libellés tronqués sur téléphone (phase 13.1) : repère les éléments dont le texte est coupé par « … » (text-overflow) ou
// dépasse sa boîte sans défilement prévu. Serveur de DÉMONSTRATION uniquement. Usage :
//   node truncation-audit.mjs [--base=http://localhost:3000] [--devices=se,p7] [--out=reports/truncation.json]
import fs from 'node:fs';
import path from 'node:path';
import { launch, newContext, login, settle, resolvePath } from './lib/session.mjs';
import { PAGES, PUBLIC_PAGES } from './lib/pages.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const BASE = arg('base', 'http://localhost:3000');
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error('--base : localhost uniquement');
process.env.BASE = BASE;
const DEVICES = arg('devices', 'se,p7').split(',');
const OUT = path.resolve(arg('out', 'reports/truncation.json'));
const browser = await launch();
const found = [];
for (const dev of DEVICES) {
  const byRole = new Map();
  for (const [role, p, name] of [...PUBLIC_PAGES, ...PAGES]) {
    if (!byRole.has(role)) byRole.set(role, []);
    byRole.get(role).push([p, name]);
  }
  for (const [role, pages] of byRole) {
    const ctx = await newContext(browser, dev, { reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    try {
      if (role) await login(page, role);
    } catch {
      await ctx.close();
      continue;
    }
    for (const [raw, name] of pages) {
      try {
        await page.goto(`${BASE}${await resolvePath(page, raw)}`, { waitUntil: 'load', timeout: 60000 });
        await settle(page);
        const hits = await page.evaluate(() => {
          const out = [];
          for (const el of document.querySelectorAll('body *')) {
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
            const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ');
            if (!text || el.children.length > 3) continue;
            const clipped =
              el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible' && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll';
            const ellipsis = cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
            const lineClamp = cs.webkitLineClamp && cs.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 1;
            if (clipped || ellipsis || lineClamp)
              out.push({
                text: text.slice(0, 70),
                kind: ellipsis ? 'ellipsis' : lineClamp ? 'line-clamp' : 'coupé',
                tag: el.tagName.toLowerCase(),
                cls: String(el.className).slice(0, 60),
              });
          }
          return out.slice(0, 15);
        });
        for (const h of hits) found.push({ device: dev, page: name, ...h });
        console.log(hits.length ? `⚠ ${dev} ${name} : ${hits.length}` : `ok ${dev} ${name}`);
      } catch (e) {
        console.log('ÉCHEC', dev, name, String(e.message).split('\n')[0].slice(0, 80));
      }
    }
    await ctx.close();
  }
}
await browser.close();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(found, null, 2));
console.log(`${found.length} libellé(s) tronqué(s) — ${OUT}`);
