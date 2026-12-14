// Captures phase 12.8 (manuel, hors CI) : 7 parcours, ordinateur + téléphones. Faux Discord, base de démonstration isolée.
// Usage : node test-support/capture-phase128.cjs <dossier-sortie> [profil]
/* eslint-disable */
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const BASE = 'http://localhost:3000';
const OUT = process.argv[2];
const ONLY = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });
const PAGES = {
  sansrole: ['/tableau-de-bord', '/aide', '/finances'],
  recrue: ['/tableau-de-bord', '/finances', '/academie', '/encyclopedie', '/zobium-intelligence', '/admin'],
  membre: ['/tableau-de-bord', '/encyclopedie', '/academie', '/strategie', '/zobium-intelligence', '/operations'],
  officier: ['/tableau-de-bord', '/admin/operations', '/membres', '/admin/automatisation'],
  capitaine: ['/tableau-de-bord', '/finances', '/classement', '/admin/rappels'],
  admin: ['/admin', '/admin/automatisation', '/admin/configuration', '/admin/rappels', '/admin/permissions'],
  proprio: ['/tableau-de-bord', '/finances', '/admin/depart-collectif', '/admin/automatisation', '/aide'],
};
const DEVICES = [
  ['pc', { viewport: { width: 1440, height: 900 } }],
  ['se', { ...devices['iPhone SE'] }],
  ['px', { ...devices['Pixel 7'] }],
];
(async () => {
  const browser = await chromium.launch();
  for (const [dev, opts] of DEVICES) {
    for (const [role, pages] of Object.entries(PAGES)) {
      if (ONLY && ONLY !== role) continue;
      const ctx = await browser.newContext(opts);
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem('robrun.guide.v1', 'done');
        } catch {}
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(15000);
      await page.goto(`${BASE}/connexion`);
      await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
      await page.locator(`#as-${role}`).click();
      await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 20000 });
      for (const p of pages) {
        const res = await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 60000 });
        await page.waitForTimeout(1200);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        console.log(dev, role, p, res && res.status(), overflow > 1 ? `DEBORDEMENT ${overflow}px` : 'ok');
        await page.screenshot({ path: `${OUT}/${dev}-${role}-${p.replace(/\W+/g, '_')}.png`, fullPage: false });
      }
      await ctx.close();
    }
  }
  await browser.close();
})();
