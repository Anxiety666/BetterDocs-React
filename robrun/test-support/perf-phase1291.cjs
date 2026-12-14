// Mesures de performance phase 12.9.1 (manuel, hors CI) : poids du document, requêtes, stabilité de mise en page (CLS), LCP, mémoire JS.
// ATTENTION : mesuré sur le serveur de DÉVELOPPEMENT (scripts non minifiés) : les octets de JavaScript sont surestimés ;
// utile pour comparer des pages entre elles, pas comme valeur de production.
// Usage : node test-support/perf-phase1291.cjs
/* eslint-disable */
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3000';
const PAGES = [
  '/tableau-de-bord',
  '/encyclopedie',
  '/encyclopedie/recherche?type=WEAPON',
  '/academie',
  '/strategie',
  '/live',
  '/operations',
  '/classement',
  '/zobium-intelligence',
];
(async () => {
  const browser = await chromium.launch();
  for (const [dev, opts] of [
    ['pc', { viewport: { width: 1440, height: 900 } }],
    ['se', { ...devices['iPhone SE'] }],
  ]) {
    const ctx = await browser.newContext(opts);
    await ctx.addInitScript(() => localStorage.setItem('robrun.guide.v1', 'done'));
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(`${BASE}/connexion`);
    await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
    await page.locator('#as-membre').click();
    await page.waitForURL(/\/(tableau-de-bord|profil|acces-refuse)/);
    console.log(`\n== ${dev}`);
    console.log('page'.padEnd(42), 'HTML Ko', 'req', 'images', 'CLS', 'LCP ms', 'tas JS Mo');
    for (const path of PAGES) {
      const reqs = [];
      page.on('response', async (r) => {
        try {
          const len = Number(r.headers()['content-length'] ?? 0);
          reqs.push({ url: r.url(), type: r.request().resourceType(), len });
        } catch {}
      });
      await page.addInitScript(() => {
        window.__cls = 0;
        window.__lcp = 0;
        new PerformanceObserver((l) =>
          l.getEntries().forEach((e) => {
            if (!e.hadRecentInput) window.__cls += e.value;
          }),
        ).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver((l) =>
          l.getEntries().forEach((e) => {
            window.__lcp = e.startTime;
          }),
        ).observe({ type: 'largest-contentful-paint', buffered: true });
      });
      const doc = await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const html = (await doc.body()).length;
      const m = await page.evaluate(() => ({
        cls: window.__cls,
        lcp: window.__lcp,
        heap: performance.memory ? performance.memory.usedJSHeapSize : 0,
      }));
      const imgs = reqs.filter((r) => r.type === 'image' && !r.url.includes('discordapp')).length;
      console.log(
        path.padEnd(42),
        String(Math.round(html / 1024)).padStart(7),
        String(reqs.length).padStart(3),
        String(imgs).padStart(6),
        m.cls.toFixed(3),
        String(Math.round(m.lcp)).padStart(6),
        (m.heap / 1048576).toFixed(1).padStart(9),
      );
      page.removeAllListeners('response');
    }
    await ctx.close();
  }
  await browser.close();
})();
