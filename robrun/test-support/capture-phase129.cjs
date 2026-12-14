// Captures phase 12.9 (manuel, hors CI) : avant/après de la refonte. Usage : node test-support/capture-phase129.cjs <dossier-sortie> [profil]
/* eslint-disable */
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const BASE = 'http://localhost:3000';
const OUT = process.argv[2];
const ONLY = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });
const PAGES = {
  membre: [
    '/tableau-de-bord',
    '/zobium-intelligence',
    '/academie',
    '/strategie',
    '/encyclopedie',
    '/encyclopedie/guide-premiers-pas-evasion-lenny',
    '/renseignements',
    '/operations',
    '/annonces',
  ],
  capitaine: ['/finances', '/classement'],
  proprio: ['/tableau-de-bord', '/admin/automatisation', '/admin', '/aide'],
};
const DEVICES = [
  ['pc', { viewport: { width: 1440, height: 900 } }],
  ['se', { ...devices['iPhone SE'] }],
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
      page.setDefaultTimeout(20000);
      await page.goto(`${BASE}/connexion`);
      await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
      await page.locator(`#as-${role}`).click();
      await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 30000 });
      for (const p of pages) {
        const res = await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 60000 });
        await page.waitForTimeout(1500);
        await page.waitForFunction(() => !/Chargement/.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        console.log(dev, role, p, res && res.status(), overflow > 1 ? `DEBORDEMENT ${overflow}px` : 'ok');
        await page.screenshot({ path: `${OUT}/${dev}-${role}-${p.replace(/\W+/g, '_')}.png`, fullPage: process.env.FULL === '1' });
      }
      await ctx.close();
    }
  }
  await browser.close();
})();
