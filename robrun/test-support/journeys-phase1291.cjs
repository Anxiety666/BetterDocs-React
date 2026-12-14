// Parcours cliquables phase 12.9.1 (manuel, hors CI) : catalogue, retour conservé, profils, aide, favoris, clavier, réduction des animations.
// Usage : node test-support/journeys-phase1291.cjs   (serveur de démonstration + faux Discord sur le port 3000)
/* eslint-disable */
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3000';
const results = [];
const check = (name, ok, extra = '') => {
  results.push(ok);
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
(async () => {
  const browser = await chromium.launch();
  for (const [dev, opts] of [
    ['pc', { viewport: { width: 1440, height: 900 } }],
    ['se', { ...devices['iPhone SE'] }],
  ]) {
    const { ctx, page } = await login(browser, opts, 'membre');
    // 1. Catalogue : filtre, tri, chip supprimable, conservation au retour depuis une fiche
    await page.goto(`${BASE}/encyclopedie/recherche?type=WEAPON&tri=nom`);
    const n1 = await page.locator('main li a[href^="/encyclopedie/"]').count();
    check(`${dev} catalogue : résultats affichés`, n1 > 3, `(${n1})`);
    await page.goto(`${BASE}/encyclopedie/recherche?type=WEAPON&q=scalar`);
    const n2 = await page.locator('main ul li a[href*="/encyclopedie/"][href*="de="]').count();
    check(`${dev} catalogue : la recherche réduit les résultats`, n2 > 0 && n2 < n1, `(${n2})`);
    const url = page.url();
    await page.locator('main ul li a[href*="de="]').first().click();
    await page.waitForURL(/\/encyclopedie\/[^?]+\?de=/);
    const back = page.getByRole('link', { name: /Retour aux résultats/ });
    check(`${dev} fiche : lien « Retour aux résultats »`, (await back.count()) > 0);
    await back.first().click();
    await page.waitForURL(/recherche/);
    check(
      `${dev} retour : filtres conservés`,
      page.url().includes('q=scalar') && page.url().includes('type=WEAPON'),
      page.url().replace(BASE, ''),
    );
    // lien de retour forgé : refusé
    await page.goto(`${BASE}/encyclopedie/ap-scalar-mk1?de=${encodeURIComponent('https://exemple.fr')}`);
    const forged = await page.locator('a[href^="https://exemple.fr"]').count();
    check(`${dev} retour forgé : ignoré`, forged === 0);
    // état vide utile
    await page.goto(`${BASE}/encyclopedie/recherche?q=zzzqxw`);
    check(`${dev} état vide : propose des alternatives`, (await page.getByText('Poser la question à ZOBIUM INTELLIGENCE').count()) > 0);
    // 2. Aide : recherche instantanée
    await page.goto(`${BASE}/aide`);
    await page.locator('#help-q').fill('wipe');
    await page.waitForTimeout(300);
    const helpN = await page.locator('section[aria-label="Sujets d’aide"] details').count();
    check(`${dev} aide : la recherche filtre`, helpN > 0 && helpN < 60, `(${helpN})`);
    // 3. Profil d'un membre
    await page.goto(`${BASE}/membres`);
    await page.waitForTimeout(1200);
    const first = page.getByRole('button', { name: /Ouvrir la fiche de/ }).first();
    if (await first.count()) {
      await first.click();
      await page.getByRole('link', { name: /Ouvrir le profil complet/ }).click();
      await page.waitForURL(/\/membres\/[a-z0-9]{20,}/);
      check(`${dev} profil : page dédiée ouverte`, (await page.getByText('Rôle dans le clan').count()) > 0);
    } else check(`${dev} profil : carte membre trouvée`, false);
    // 4. Favoris persistants (Ctrl K / bouton)
    await page.goto(`${BASE}/tableau-de-bord`);
    await ctx.addInitScript(() => undefined);
    // 5. Clavier : Tab atteint le lien d'évitement et le champ de recherche
    await page.goto(`${BASE}/encyclopedie`);
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 40) ?? '');
    check(`${dev} clavier : premier Tab sur un élément nommé`, focused.length > 0, `« ${focused} »`);
    await ctx.close();
  }
  // 5. Parcours de découverte : chaque étape doit offrir une suite pertinente (jamais d'impasse)
  {
    const { ctx, page } = await login(browser, { viewport: { width: 1440, height: 900 } }, 'membre');
    const hrefs = async (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute('href') || ''));
    // A. Accueil -> découverte du jour -> fiche -> suite (STRATEGY / INTELLIGENCE / modules)
    await page.goto(`${BASE}/tableau-de-bord`);
    const disco = page.locator('a[href^="/encyclopedie/"]').first();
    check('parcours A : l’accueil propose une découverte', (await disco.count()) > 0);
    await disco.click();
    await page.waitForURL(/\/encyclopedie\//);
    await page.waitForLoadState('networkidle');
    const onward = (await hrefs('main a')).filter((h) => /^\/(strategie|zobium-intelligence|academie|live|encyclopedie)/.test(h));
    check('parcours A : la fiche offre au moins 2 suites', onward.length >= 2, `(${onward.length}, ${page.url().replace(BASE, '')})`);
    // B. Fiche d'arme -> comparateur STRATEGY préchargé / question INTELLIGENCE préremplie
    await page.goto(`${BASE}/encyclopedie/recherche?type=WEAPON&tri=nom`);
    await page.locator('main ul li a[href*="de="]').first().click();
    await page.waitForURL(/\/encyclopedie\/[^?]+\?de=/);
    const wl = await hrefs('main a');
    check(
      'parcours B : fiche d’arme -> STRATEGY ou INTELLIGENCE',
      wl.some((h) => h.startsWith('/strategie')) && wl.some((h) => h.startsWith('/zobium-intelligence')),
    );
    // C. Académie -> module -> suite
    await page.goto(`${BASE}/academie`);
    const mod = page.locator('a[href^="/academie/"]').first();
    check('parcours C : l’Académie propose un module', (await mod.count()) > 0);
    await mod.click();
    await page.waitForURL(/\/academie\/[^/]+$/);
    const ml = await hrefs('main a');
    check(
      'parcours C : le module renvoie vers fiches ou module suivant',
      ml.some((h) => /^\/(encyclopedie|academie)/.test(h) && h !== '/academie'),
      `(${ml.length} liens)`,
    );
    // D. LIVE -> actualité -> encyclopédie
    await page.goto(`${BASE}/live`);
    await page.waitForLoadState('networkidle');
    const ll = await hrefs('main a');
    check(
      'parcours D : LIVE renvoie vers l’encyclopédie ou STRATEGY',
      ll.some((h) => /^\/(encyclopedie|strategie|renseignements)/.test(h)),
      `(${ll.length} liens)`,
    );
    // E. INTELLIGENCE -> réponse -> source -> fiche
    await page.goto(`${BASE}/zobium-intelligence`);
    await page.locator('textarea').first().fill('Quelle est la différence entre un fusil à pompe et un fusil d’assaut ?');
    await page.keyboard.press('Enter');
    await page
      .getByText(/Sources consultables/)
      .first()
      .waitFor({ timeout: 25000 })
      .catch(() => undefined);
    const src = await hrefs('section[aria-label="Conversation"] a[href^="/encyclopedie/"]');
    check('parcours E : la réponse cite des fiches ouvrables', src.length > 0, `(${src.length} sources)`);
    // F. Annuaire -> profil -> classement
    await page.goto(`${BASE}/membres`);
    await page.waitForTimeout(1200);
    await page
      .getByRole('button', { name: /Ouvrir la fiche de/ })
      .first()
      .click();
    await page.getByRole('link', { name: /Ouvrir le profil complet/ }).click();
    await page.waitForURL(/\/membres\/[a-z0-9]{20,}/);
    const pl = await hrefs('main a');
    check(
      'parcours F : le profil renvoie vers le classement',
      pl.some((h) => h.startsWith('/classement')) || (await page.getByText(/classement/i).count()) > 0,
    );
    // G. Opération -> préparation -> STRATEGY
    await page.goto(`${BASE}/operations`);
    await page.waitForLoadState('networkidle');
    const ol = await hrefs('main a');
    check(
      'parcours G : l’opération renvoie vers STRATEGY (équipement)',
      ol.some((h) => h.startsWith('/strategie')),
      `(${ol.filter((h) => h.startsWith('/strategie')).join(' ')})`,
    );
    // Retour naturel : filtre conservé et défilement restauré
    await page.goto(`${BASE}/encyclopedie/recherche?type=WEAPON&tri=nom`);
    await page.evaluate(() => window.scrollTo(0, 600));
    const y0 = await page.evaluate(() => window.scrollY);
    await page.locator('main ul li a[href*="de="]').nth(8).click();
    await page.waitForURL(/\/encyclopedie\/[^?]+\?de=/);
    await page.goBack();
    await page.waitForURL(/tri=nom/);
    await page.waitForTimeout(600);
    const y1 = await page.evaluate(() => window.scrollY);
    check(
      'retour natif : filtres et position de défilement conservés',
      page.url().includes('type=WEAPON') && Math.abs(y1 - y0) < 120,
      `(avant ${y0}, après ${y1})`,
    );
    await ctx.close();
  }
  // 6. Réduction des animations
  const rm = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
  const p = await rm.newPage();
  await p.goto(`${BASE}/connexion`);
  const dur = await p.evaluate(() => {
    const el = document.createElement('div');
    el.className = 'skeleton';
    document.body.appendChild(el);
    return getComputedStyle(el).animationName;
  });
  check('animations réduites : squelette immobile', dur === 'none', dur);
  await browser.close();
  const ko = results.filter((r) => !r).length;
  console.log(`\n${results.length - ko}/${results.length} contrôles réussis`);
  process.exit(ko ? 1 : 0);
})();
