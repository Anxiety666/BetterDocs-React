// Audit ergonomique automatique (phase 11.1) : mesures objectives sur toutes les pages, ordinateur ET téléphone.
// Manuel, hors CI : Playwright + faux Discord, base de démonstration. Lecture seule (aucune écriture, aucun message).
// Usage : node test-support/ui-audit-phase111.cjs [sortie.json]
/* eslint-disable */
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const BASE = 'http://localhost:3000';
const OUTFILE = process.argv[2] || '/tmp/ui-audit.json';

async function ctxFor(browser, opts) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('robrun.guide.v1', 'done');
    } catch {}
  });
  return ctx;
}
async function loginAs(page, key) {
  await page.goto(`${BASE}/connexion`);
  await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
  await page.locator(`#as-${key}`).click();
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 20000 });
}

const measure = () => {
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const sel = (e) => {
    const t = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    return `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.split(/\s+/).slice(0, 3).join('.') : ''} « ${t} »`;
  };
  const out = { tap: [], small: [], num: [], noName: [], noLabel: [], noAlt: [], h1: document.querySelectorAll('h1').length, overflow: 0 };
  out.overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  const inText = (e) => {
    // lien « dans une phrase » : ne compte pas comme cible tactile isolée
    const s = getComputedStyle(e);
    return s.display === 'inline' && !!e.closest('p, li, dd, span.text-sm, .hint');
  };
  for (const e of document.querySelectorAll(
    'button, a[href], select, input:not([type=hidden]), textarea, summary, [role=tab], [role=switch]',
  )) {
    if (
      !vis(e) ||
      e.disabled ||
      e.matches('a.sr-only') ||
      e.matches('button[class*="after:absolute"]') ||
      (innerWidth >= 1024 && e.matches('nav a, aside a') && e.getBoundingClientRect().height >= 32)
    )
      continue;
    const r = e.getBoundingClientRect();
    const isBox = e.matches('input[type=checkbox], input[type=radio]');
    if (!inText(e) && (isBox ? r.height < 20 || r.width < 20 : r.height < 36 || r.width < 32))
      out.tap.push(`${Math.round(r.width)}x${Math.round(r.height)} ${sel(e)}`);
    const name = (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || '').trim();
    if (e.matches('button, a[href]') && !name && !e.querySelector('img[alt]:not([alt=""])')) out.noName.push(sel(e));
    if (e.matches('input:not([type=checkbox]):not([type=radio]), select, textarea')) {
      const labelled =
        e.getAttribute('aria-label') ||
        e.getAttribute('aria-labelledby') ||
        (e.id && document.querySelector(`label[for="${e.id}"]`)) ||
        e.closest('label');
      if (!labelled) out.noLabel.push(sel(e));
    }
  }
  for (const e of document.querySelectorAll('img')) if (!e.hasAttribute('alt')) out.noAlt.push(e.src.slice(-40));
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (!n.textContent.trim()) continue;
    const p = n.parentElement;
    if (!p || seen.has(p) || !vis(p) || p.closest('script, style, svg')) continue;
    seen.add(p);
    const fs = parseFloat(getComputedStyle(p).fontSize);
    if (fs < 12) out.small.push(`${fs}px ${sel(p)}`);
  }
  // Chiffres dans les tableaux : alignés à droite et en chiffres tabulaires
  for (const td of document.querySelectorAll('td')) {
    if (!vis(td)) continue;
    const t = td.textContent.trim();
    if (/^[+\-−]?\d[\d\s .,]*\s?(%|pièces?|€)?$/.test(t) && t.length > 2) {
      const s = getComputedStyle(td);
      const tab = (s.fontVariantNumeric || '').includes('tabular');
      const right = s.textAlign === 'right' || s.textAlign === 'end';
      if (!tab || !right) out.num.push(`${tab ? '' : 'sans tabular '}${right ? '' : 'non aligné à droite '}${sel(td)}`);
    }
  }
  return out;
};

(async () => {
  const browser = await chromium.launch();
  const report = {};
  for (const [label, opts] of [
    ['ordinateur', { viewport: { width: 1440, height: 900 } }],
    ['telephone', { ...devices['iPhone 13'] }],
  ]) {
    const ctx = await ctxFor(browser, opts);
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await loginAs(page, 'proprio');
    await page.goto(`${BASE}/tableau-de-bord`);
    const hrefs = await page.evaluate(() => [
      ...new Set([...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href'))),
    ]);
    const pages = [
      ...new Set([...hrefs.filter((h) => !/^\/(api|deconnexion|connexion)/.test(h)), '/admin/rappels', '/admin/automatisation']),
    ].sort();
    for (const p of pages) {
      try {
        await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 45000 });
        await page.waitForTimeout(1800);
        report[`${label} ${p}`] = await page.evaluate(measure);
      } catch (e) {
        report[`${label} ${p}`] = { error: String(e.message).split('\n')[0] };
      }
    }
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(OUTFILE, JSON.stringify(report, null, 1));
  const tot = { tap: 0, small: 0, num: 0, noName: 0, noLabel: 0, noAlt: 0, overflow: 0, notOneH1: 0 };
  for (const [k, v] of Object.entries(report)) {
    if (v.error) {
      console.log('ERREUR', k, v.error);
      continue;
    }
    tot.tap += v.tap.length;
    tot.small += v.small.length;
    tot.num += v.num.length;
    tot.noName += v.noName.length;
    tot.noLabel += v.noLabel.length;
    tot.noAlt += v.noAlt.length;
    tot.overflow += v.overflow > 1 ? 1 : 0;
    tot.notOneH1 += v.h1 === 1 ? 0 : 1;
  }
  console.log(`${Object.keys(report).length} pages mesurées`, JSON.stringify(tot));
})();
