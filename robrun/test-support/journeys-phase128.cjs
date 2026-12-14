// Parcours cliquables phase 12.8 (manuel, hors CI) : formulaires, recherches, filtres, assistant, navigation. Faux Discord, base de démonstration isolée.
// Usage : node test-support/journeys-phase128.cjs <dossier-sortie>
/* eslint-disable */
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const BASE = 'http://localhost:3000';
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const DEVICES = [
  ['pc', { viewport: { width: 1440, height: 900 } }],
  ['se', { ...devices['iPhone SE'] }],
  ['px', { ...devices['Pixel 7'] }],
];
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(ok ? 'OK  ' : 'KO  ', name, extra);
};
async function login(browser, opts, role) {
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
  return { ctx, page };
}
const shot = (page, dev, name) => page.screenshot({ path: `${OUT}/${dev}-${name}.png`, fullPage: false });
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

(async () => {
  const browser = await chromium.launch();
  for (const [dev, opts] of DEVICES) {
    // 1. Automatisations (proprio) : recherche « technique », vue essentielle, ouverture de la configuration
    {
      const { ctx, page } = await login(browser, opts, 'proprio');
      await page.goto(`${BASE}/admin/automatisation`, { waitUntil: 'load', timeout: 60000 });
      await page.getByPlaceholder('Nom ou description').waitFor();
      const total = await page.locator('article[aria-label]').count();
      await page.getByPlaceholder('Nom ou description').fill('technique');
      await page.waitForTimeout(500);
      const tech = await page.locator('article[aria-label]').count();
      check(`${dev} automatisations : 26 cartes`, total === 26, `(${total})`);
      check(`${dev} automatisations : recherche « technique » > 0`, tech > 0 && tech < total, `(${tech})`);
      await page.getByPlaceholder('Nom ou description').fill('');
      const first = page.locator('article[aria-label]').first();
      await first.locator('summary', { hasText: 'Tous les détails' }).click();
      const txt = await first.innerText();
      for (const k of ['Salon Discord', 'Prochaine exécution', 'Fréquence et horaire', 'Rôle notifié', 'Message'])
        check(`${dev} carte essentielle : « ${k} »`, txt.includes(k));
      await first.scrollIntoViewIfNeeded();
      await shot(page, dev, 'automatisation-carte');
      await first.getByRole('button', { name: /Configurer/ }).click();
      await page.waitForTimeout(400);
      await shot(page, dev, 'automatisation-configurer');
      check(`${dev} automatisations : pas de débordement`, (await overflow(page)) <= 1);
      await ctx.close();
    }
    // 2. Assistant (membre) : poser une question, lire la réponse sourcée
    {
      const { ctx, page } = await login(browser, opts, 'membre');
      await page.goto(`${BASE}/zobium-intelligence`, { waitUntil: 'load', timeout: 60000 });
      const box = page.getByPlaceholder('Posez votre question');
      await box.fill('Comment fonctionne la police ?');
      await box.press('Enter');
      await page.waitForTimeout(5000);
      const body = await page.locator('main').innerText();
      check(`${dev} assistant : réponse affichée avec sources`, /Sources?/i.test(body) && /police/i.test(body));
      await shot(page, dev, 'assistant-reponse');
      await box.fill('Quel est le bonus des postes de contrôle ?');
      await box.press('Enter');
      await page.waitForTimeout(5000);
      await shot(page, dev, 'assistant-inconnu');
      check(`${dev} assistant : pas de débordement`, (await overflow(page)) <= 1);
      await ctx.close();
    }
    // 3. Encyclopédie (membre) : recherche et fiche
    {
      const { ctx, page } = await login(browser, opts, 'membre');
      await page.goto(`${BASE}/encyclopedie`, { waitUntil: 'load', timeout: 60000 });
      const s = page.getByPlaceholder('Une clé, une arme, un braquage…');
      await s.fill('wipe');
      await s.press('Enter');
      await page.waitForTimeout(2500);
      const links = await page.locator('main a[href^="/encyclopedie/"]').count();
      check(`${dev} encyclopédie : recherche « wipe » renvoie des fiches`, links > 0, `(${links})`);
      await shot(page, dev, 'encyclopedie-recherche');
      await page.goto(`${BASE}/encyclopedie?q=zzzzqqq`, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      await shot(page, dev, 'encyclopedie-vide');
      await ctx.close();
    }
    // 4. Opérations (officier) : formulaire invalide → erreur visible dans la boîte de dialogue
    {
      const { ctx, page } = await login(browser, opts, 'officier');
      await page.goto(`${BASE}/admin/operations`, { waitUntil: 'load', timeout: 60000 });
      await page.getByRole('button', { name: /Nouvelle opération/ }).click();
      await page.waitForTimeout(500);
      const dlg = page.locator('dialog[open]');
      await dlg
        .getByRole('button', { name: /Enregistrer|Créer|Publier/ })
        .last()
        .click();
      await dlg
        .locator('[role="alert"]')
        .first()
        .waitFor({ timeout: 8000 })
        .catch(() => {});
      const alert = await dlg.locator('[role="alert"]').count();
      check(`${dev} opération : erreur de formulaire visible`, alert > 0);
      await shot(page, dev, 'operation-erreur');
      await ctx.close();
    }
    // 5. Navigation et pages principales (membre)
    {
      const { ctx, page } = await login(browser, opts, 'membre');
      for (const p of ['/tableau-de-bord', '/academie', '/strategie']) {
        const res = await page.goto(`${BASE}${p}`, { waitUntil: 'load', timeout: 60000 });
        await page.waitForTimeout(800);
        check(`${dev} ${p} : 200 et sans débordement`, res.status() === 200 && (await overflow(page)) <= 1);
        await shot(page, dev, p.replace(/\W+/g, '_'));
      }
      if (dev !== 'pc') {
        const menu = page.getByRole('button', { name: 'Menu', exact: true });
        if (await menu.count()) {
          await menu.click();
          await page.waitForTimeout(500);
          await shot(page, dev, 'menu-telephone');
          check(`${dev} menu téléphone ouvert (feuille)`, await page.getByRole('dialog', { name: 'Menu' }).isVisible());
        } else check(`${dev} menu téléphone : bouton trouvé`, false);
      }
      await ctx.close();
    }
    // 6. Finances (capitaine) et administration (admin)
    {
      const { ctx, page } = await login(browser, opts, 'capitaine');
      const res = await page.goto(`${BASE}/finances`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForTimeout(800);
      check(`${dev} finances : 200`, res.status() === 200);
      await shot(page, dev, 'finances');
      await ctx.close();
      const a = await login(browser, opts, 'admin');
      const r2 = await a.page.goto(`${BASE}/admin`, { waitUntil: 'load', timeout: 60000 });
      await a.page.waitForTimeout(800);
      check(`${dev} administration : 200`, r2.status() === 200);
      await shot(a.page, dev, 'admin');
      await a.ctx.close();
    }
  }
  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies`);
  void 0;
})();
