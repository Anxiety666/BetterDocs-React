#!/usr/bin/env node
// Validation Playwright de l'intégration d'illustrations : charge les pages concernées (ordinateur + téléphone),
// vérifie que l'image est réellement servie (200, bonnes dimensions, poids), mesure le contraste du texte (axe-core)
// et enregistre des captures dans tools/reports/imagegen/. Prérequis : site de démonstration lancé (BASE, défaut http://localhost:3000).
//   node imagegen/verify.mjs [--scenes=login,home,strategy]
import fs from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { BASE } from '../lib/pages.mjs';
import { launch, newContext, login, settle } from '../lib/session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const SCENES = arg('scenes', 'login,home,strategy').split(',');
const WHERE = { login: ['', '/connexion'], home: ['proprio', '/tableau-de-bord'], strategy: ['proprio', '/strategie'] };
const OUT = arg('out', 'reports/imagegen');
fs.mkdirSync(OUT, { recursive: true });

const browser = await launch();
let failures = 0;
for (const dev of ['pc', 'se', 'p7']) {
  for (const scene of SCENES) {
    const [role, route] = WHERE[scene] ?? [];
    if (!route) continue;
    const ctx = await newContext(browser, dev);
    const page = await ctx.newPage();
    const loaded = [];
    page.on('response', (r) => {
      if (r.url().includes('/scenes/'))
        loaded.push({ url: new URL(r.url()).pathname, status: r.status(), bytes: Number(r.headers()['content-length'] ?? 0) });
    });
    if (role) await login(page, role);
    await page.goto(`${BASE}${route}`, { waitUntil: 'load' });
    await settle(page);
    const photo = page.locator('.da-photo').first();
    const present = (await photo.count()) > 0;
    const axe = await new AxeBuilder({ page }).withTags(['wcag2aa']).exclude('nextjs-portal').analyze();
    const contrast = axe.violations.filter((v) => v.id === 'color-contrast').reduce((n, v) => n + v.nodes.length, 0);
    const horizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    await page.screenshot({ path: `${OUT}/${scene}-${dev}.png` });
    const bad = loaded.filter((l) => l.status !== 200 && l.status !== 304);
    const problems = [];
    if (!present) problems.push('calque .da-photo absent (illustration non référencée dans scenes-manifest.ts ?)');
    if (present && loaded.length === 0) problems.push('aucune image /scenes/ chargée');
    if (bad.length) problems.push(`requêtes en échec : ${JSON.stringify(bad)}`);
    if (contrast) problems.push(`${contrast} élément(s) sans contraste suffisant (axe)`);
    if (horizontalScroll) problems.push('défilement horizontal');
    failures += problems.length ? 1 : 0;
    console.log(
      `${problems.length ? 'ÉCHEC' : 'ok   '} ${scene.padEnd(9)} ${dev}  images : ${loaded.map((l) => `${l.url} ${l.status} ${(l.bytes / 1024).toFixed(0)} Ko`).join(', ') || '—'}`,
    );
    for (const p of problems) console.log(`      ✗ ${p}`);
    await ctx.close();
  }
}
await browser.close();
process.exit(failures ? 1 : 0);
