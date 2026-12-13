// Captures phase 12.7 (manuel, hors CI) : pages clés par rôle, ordinateur ET téléphone. Faux Discord, base de démonstration, lecture seule.
// Usage : node test-support/capture-phase127.cjs <dossier-sortie>
/* eslint-disable */
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const BASE = 'http://localhost:3000';
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const PAGES = {
  sansrole: ['/tableau-de-bord', '/aide'],
  recrue: ['/tableau-de-bord', '/finances', '/academie', '/aide'],
  membre: ['/tableau-de-bord', '/encyclopedie', '/academie', '/strategie'],
  officier: ['/tableau-de-bord', '/admin/operations', '/membres'],
  capitaine: ['/tableau-de-bord', '/finances', '/admin'],
  admin: ['/admin', '/admin/automatisation', '/admin/configuration', '/admin/permissions'],
  proprio: ['/tableau-de-bord', '/admin', '/admin/depart-collectif', '/aide'],
};
(async () => {
  const browser = await chromium.launch();
  for (const [dev, opts] of [
    ['pc', { viewport: { width: 1440, height: 900 } }],
    ['tel', { ...devices['iPhone 13'] }],
  ]) {
    for (const [role, pages] of Object.entries(PAGES)) {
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
        await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 45000 });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${OUT}/${dev}-${role}-${p.replace(/\W+/g, '_')}.png`, fullPage: false });
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log('captures écrites dans', OUT);
})();
