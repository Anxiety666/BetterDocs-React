// Audit d'accessibilité automatisé : axe-core (WCAG 2.0/2.1/2.2 niveaux A et AA) sur les pages principales.
// Usage : node a11y-axe.mjs [--devices=pc,se,p7] [--filter=regex] [--out=reports/a11y-axe.json]
// AUCUNE règle désactivée. Seul l'indicateur du serveur de développement Next (<nextjs-portal>) est exclu : ce n'est pas le produit.
import fs from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { BASE, PAGES, PUBLIC_PAGES } from './lib/pages.mjs';
import { launch, newContext, login, resolvePath, settle, DEVICE_LABEL } from './lib/session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const DEVICES = arg('devices', 'pc,se,p7').split(',');
const FILTER = new RegExp(arg('filter', '.'));
const OUT = arg('out', 'reports/a11y-axe.json');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const results = [];
const failures = [];
const browser = await launch();
for (const dev of DEVICES) {
  const groups = new Map();
  for (const [role, path, name] of [...PUBLIC_PAGES, ...PAGES]) {
    if (!FILTER.test(name)) continue;
    if (!groups.has(role)) groups.set(role, []);
    groups.get(role).push([path, name]);
  }
  for (const [role, pages] of groups) {
    const ctx = await newContext(browser, dev);
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    if (role) await login(page, role);
    for (const [rawPath, name] of pages) {
      const path = await resolvePath(page, rawPath);
      let res;
      try {
        res = await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 90000 });
        await settle(page);
      } catch (e) {
        // Une page lente (compilation à froid en développement) ne doit pas arrêter tout l'audit : cause notée, page suivante.
        console.log(dev.padEnd(3), name.padEnd(24), `ÉCHEC : ${String(e.message).split('\n')[0].slice(0, 100)}`);
        failures.push({ page: name, path, device: dev, cause: String(e.message).split('\n')[0].slice(0, 200) });
        continue;
      }
      // La page peut recharger (hydratation, redirection) pendant l'analyse : on attend la fin de la navigation et on réessaie.
      let axe;
      for (let essai = 1; ; essai += 1) {
        try {
          axe = await new AxeBuilder({ page }).withTags(TAGS).exclude('nextjs-portal').analyze();
          break;
        } catch (e) {
          if (essai >= 3 || !/navigation|context was destroyed/i.test(String(e))) throw e;
          await settle(page);
        }
      }
      const slim = (v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        tags: v.tags.filter((t) => t.startsWith('wcag') || t === 'best-practice'),
        nodes: v.nodes.length,
        samples: v.nodes
          .slice(0, 3)
          .map((n) => ({ target: n.target.join(' '), summary: (n.failureSummary || '').split('\n').slice(1, 3).join(' ').slice(0, 220) })),
      });
      results.push({
        page: name,
        path,
        device: dev,
        status: res?.status(),
        violations: axe.violations.map(slim),
        needsReview: axe.incomplete.map(slim),
        passes: axe.passes.length,
      });
      console.log(
        dev.padEnd(3),
        name.padEnd(24),
        `violations=${axe.violations.length} (nœuds ${axe.violations.reduce((n, v) => n + v.nodes.length, 0)})  à-vérifier=${axe.incomplete.length}`,
      );
    }
    await ctx.close();
  }
  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ tags: TAGS, partial: dev, base: BASE, generatedAt: new Date().toISOString(), results }, null, 2));
}
await browser.close();
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync(
  OUT,
  JSON.stringify(
    { tags: TAGS, devices: DEVICES.map((d) => DEVICE_LABEL[d]), base: BASE, generatedAt: new Date().toISOString(), results, failures },
    null,
    2,
  ),
);
console.log('Écrit', OUT);
