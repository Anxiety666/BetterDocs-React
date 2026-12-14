// Captures phase 12.9.1 (manuel, hors CI). Usage : node test-support/capture-phase1291.cjs <dossier> [filtre-regex-page] ; variables : DEV=pc,se,p7 FULL=1 BASE=http://localhost:3000
/* eslint-disable */
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = process.argv[2];
const FILTER = process.argv[3] ? new RegExp(process.argv[3]) : null;
fs.mkdirSync(OUT, { recursive: true });
const PAGES = {
  membre: [
    '/tableau-de-bord',
    '/annonces',
    '/operations',
    '/membres',
    '/profil',
    '/encyclopedie',
    '/encyclopedie/recherche?type=WEAPON',
    '/encyclopedie/recherche?q=pistolet&type=WEAPON&tri=nom&vue=liste',
    '/encyclopedie/guide-premiers-pas-evasion-lenny',
    '/academie',
    '/live',
    '/renseignements',
    '/zobium-intelligence',
    '/strategie',
    '/classement',
    '/aide',
    '/membres/cmxmxt6q500057d7qs6sk45ef',
  ],
  capitaine: ['/finances', '/classement', '/banque'],
  proprio: [
    '/tableau-de-bord',
    '/admin',
    '/admin/automatisation',
    '/admin/veille',
    '/admin/configuration',
    '/admin/operations',
    '/admin/roles',
    '/admin/membres',
    '/admin/annonces',
    '/admin/encyclopedie',
    '/admin/academie',
    '/admin/rappels',
    '/admin/bot',
    '/admin/permissions',
    '/banque',
    '/corrections',
    '/sessions',
  ],
};
const ALL = {
  pc: { viewport: { width: 1440, height: 900 } },
  se: { ...devices['iPhone SE'] },
  p7: { ...devices['Pixel 7'] },
};
const DEV = (process.env.DEV || 'pc,se').split(',');
(async () => {
  const browser = await chromium.launch();
  for (const dev of DEV) {
    for (const [role, pages] of Object.entries(PAGES)) {
      const todo = pages.filter((p) => !FILTER || FILTER.test(`${role}:${p}`));
      if (todo.length === 0) continue;
      const ctx = await browser.newContext(ALL[dev]);
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem('robrun.guide.v1', 'done');
        } catch {}
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(20000);
      await page.goto(`${BASE}/connexion`);
      await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
      await page.locator(`#as-${role}`).click();
      await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 30000 });
      for (const p of todo) {
        const res = await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 90000 });
        await page.waitForTimeout(1200);
        await page.waitForFunction(() => !/Chargement/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(500);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        console.log(dev, role, p, res && res.status(), overflow > 1 ? `DEBORDEMENT ${overflow}px` : 'ok');
        await page.screenshot({ path: `${OUT}/${dev}-${role}-${p.replace(/\W+/g, '_')}.png`, fullPage: process.env.FULL === '1' });
      }
      await ctx.close();
    }
  }
  await browser.close();
})();
