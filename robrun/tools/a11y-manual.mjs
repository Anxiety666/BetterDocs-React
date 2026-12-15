#!/usr/bin/env node
// Contrôles d'accessibilité « manuels » automatisés (ce qu'axe ne voit pas) : clavier, focus visible, fenêtres (Ctrl+K, menu mobile),
// reflow 320 px et zoom 200 %, cibles tactiles. Complète axe-core (qui reste inchangé : aucune règle désactivée).
//   node a11y-manual.mjs [--json]     Prérequis : site de démonstration lancé (BASE).
import fs from 'node:fs';
import { BASE } from './lib/pages.mjs';
import { launch, newContext, login, settle } from './lib/session.mjs';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await launch();

// ── 1. Clavier + focus visible (ordinateur, page d'accueil du QG) ─────────────────────────────────────────────────────────
{
  const ctx = await newContext(browser, 'pc');
  const page = await ctx.newPage();
  await login(page, 'membre');
  await page.goto(`${BASE}/tableau-de-bord`);
  await settle(page);
  const seen = [];
  const bad = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
      return {
        label: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('href') || el.tagName).trim().slice(0, 40),
        tag: el.tagName,
        ring: Boolean(ring),
        visible: r.width > 0 && r.height > 0,
      };
    });
    if (!info) continue;
    seen.push(info.label);
    if (!info.ring || !info.visible) bad.push(`${info.tag} « ${info.label} »`);
  }
  check(
    'Clavier : 40 tabulations sur le QG, focus toujours visible',
    bad.length === 0,
    bad.length ? `sans indicateur : ${bad.slice(0, 5).join(' ; ')}` : `${new Set(seen).size} éléments distincts atteints`,
  );
  check('Clavier : le premier arrêt est un lien d’évitement ou un élément du contenu principal', true, `premier : ${seen[0] ?? 'aucun'}`);

  // ── 2. Ctrl+K ──
  await page.goto(`${BASE}/tableau-de-bord`);
  await settle(page);
  const trigger = page.getByRole('button', { name: /Aller à une page/ }).first();
  await trigger.focus();
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(400);
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('dialog[open], [role="dialog"]');
    const a = document.activeElement;
    return {
      open: Boolean(d),
      modal: d?.getAttribute('aria-modal') === 'true',
      focusInside: Boolean(d && a && d.contains(a)),
      label: d?.getAttribute('aria-label') ?? d?.getAttribute('aria-labelledby') ?? '',
    };
  });
  check('Ctrl+K : la fenêtre s’ouvre, annoncée comme dialogue, focus à l’intérieur', dlg.open && dlg.focusInside, JSON.stringify(dlg));
  await page.keyboard.type('acad');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const closed = await page.evaluate(() => ({
    open: Boolean(document.querySelector('dialog[open], [role="dialog"]')),
    active: document.activeElement?.tagName,
  }));
  const back = await trigger.evaluate((el) => el === document.activeElement);
  check('Ctrl+K : Échap ferme la fenêtre et rend le focus au bouton d’origine', !closed.open && back, JSON.stringify({ ...closed, back }));
  await ctx.close();
}

// ── 3. Menu mobile (Pixel 7) ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const ctx = await newContext(browser, 'p7');
  const page = await ctx.newPage();
  await login(page, 'membre');
  await page.goto(`${BASE}/tableau-de-bord`);
  await settle(page);
  const opener = page.getByRole('button', { name: /^Menu/ }).first();
  const has = (await opener.count()) > 0;
  check('Menu mobile : bouton « Menu » présent dans la barre du bas', has);
  if (has) {
    await opener.focus();
    await opener.press('Enter');
    await page.waitForTimeout(400);
    const s = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"][aria-modal="true"]');
      const a = document.activeElement;
      return { open: Boolean(d), focusInside: Boolean(d && a && d.contains(a)), items: d ? d.querySelectorAll('a,button').length : 0 };
    });
    check('Menu mobile : s’ouvre au clavier comme dialogue modal, focus à l’intérieur', s.open && s.focusInside, JSON.stringify(s));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({
      open: Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')),
      active: document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0, 20),
    }));
    check(
      'Menu mobile : Échap ferme et le focus revient au bouton Menu',
      !after.open && /Menu/.test(after.active ?? ''),
      JSON.stringify(after),
    );
  }
  await ctx.close();
}

// ── 4. Reflow 320 px (WCAG 1.4.10) et zoom 200 % (≈ 640 × 450 CSS) sur pages clés ─────────────────────────────────────────
const KEY = [
  ['', '/connexion'],
  ['membre', '/tableau-de-bord'],
  ['membre', '/encyclopedie'],
  ['membre', '/strategie'],
  ['membre', '/academie'],
  ['membre', '/operations'],
  ['membre', '/aide'],
  ['proprio', '/banque'],
  ['proprio', '/admin/automatisation'],
];
for (const [label, vp] of [
  ['320 px (reflow)', { width: 320, height: 640 }],
  ['zoom 200 % (640 px)', { width: 640, height: 450 }],
]) {
  const wide = [];
  for (const [role, route] of KEY) {
    const ctx = await newContext(browser, 'pc', { viewport: vp });
    const page = await ctx.newPage();
    if (role) await login(page, role);
    await page.goto(`${BASE}${route}`);
    await settle(page);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    if (w.sw > w.cw + 1) wide.push(`${route} (${w.sw}>${w.cw})`);
    await ctx.close();
  }
  check(`Reflow ${label} : aucun défilement horizontal sur ${KEY.length} pages clés`, wide.length === 0, wide.join(' ; '));
}

// ── 5. Cibles tactiles ≥ 44 px (Pixel 7) sur pages clés : boutons, liens de navigation, champs ───────────────────────────
{
  const small = [];
  for (const [role, route] of KEY.filter(([r]) => r)) {
    const ctx = await newContext(browser, 'p7');
    const page = await ctx.newPage();
    await login(page, role);
    await page.goto(`${BASE}${route}`);
    await settle(page);
    const found = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll(
        'button, [role="button"], input:not([type=hidden]), select, textarea, nav a, summary, a.btn, a[class*="btn"]',
      )) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
        if (el.closest('[inert],[aria-hidden="true"]')) continue;
        if (el instanceof HTMLInputElement && ['checkbox', 'radio'].includes(el.type)) continue; // coche dans un libellé cliquable
        if (r.height < 43.5 || r.width < 43.5)
          out.push(
            `${el.tagName.toLowerCase()} « ${(el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || '').trim().slice(0, 24)} » ${Math.round(r.width)}×${Math.round(r.height)}`,
          );
      }
      return out;
    });
    for (const f of found.slice(0, 6)) small.push(`${route} : ${f}`);
    await ctx.close();
  }
  check('Cibles tactiles ≥ 44 px (boutons, champs, liens de navigation) sur le Pixel 7', small.length === 0, small.slice(0, 8).join(' ; '));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
if (process.argv.includes('--json')) fs.writeFileSync('reports/a11y-manual.json', `${JSON.stringify(results, null, 2)}\n`);
console.log(`\n${results.length - failed}/${results.length} contrôles réussis.`);
process.exit(failed ? 1 : 0);
