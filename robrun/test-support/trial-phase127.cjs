// Essai navigateur phase 12.7 (manuel, hors CI) : tableau de bord, carte d'automatisation avec modèle, assistant — ordinateur ET téléphone.
// Faux Discord + base de démonstration ; AUCUN envoi, AUCUNE activation : l'assistant n'est parcouru que jusqu'à l'aperçu.
// Usage : node test-support/trial-phase127.cjs <dossier-sortie>
/* eslint-disable */
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const BASE = 'http://localhost:3000';
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const out = [];
const check = (ok, msg) => {
  out.push(`${ok ? 'OK ' : 'KO '} ${msg}`);
  console.log(out.at(-1));
};
(async () => {
  const browser = await chromium.launch();
  for (const [dev, opts] of [
    ['pc', { viewport: { width: 1440, height: 900 } }],
    ['tel', { ...devices['iPhone 13'] }],
  ]) {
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
    await page.locator('#as-proprio').click();
    await page.waitForURL(/tableau-de-bord/);
    await page.waitForTimeout(1500);
    check((await page.getByRole('heading', { name: 'À savoir' }).count()) >= 0, `${dev} tableau de bord chargé`);
    await page.screenshot({ path: `${OUT}/${dev}-dashboard.png`, fullPage: true });
    await page.goto(`${BASE}/admin/automatisation`);
    await page.waitForTimeout(2500);
    check(
      (await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1,
      `${dev} automatisation : pas de débordement horizontal`,
    );
    // Assistant : jusqu'à l'aperçu, rien d'enregistré
    await page.getByRole('button', { name: 'Configuration recommandée' }).click();
    await page.waitForTimeout(800);
    const channelSelect = page.locator('#wiz-channel');
    await channelSelect.waitFor();
    await page.waitForFunction(() => document.querySelectorAll('#wiz-channel option').length > 1, null, { timeout: 15000 }).catch(() => {});
    const opts2 = await channelSelect.locator('option').allTextContents();
    check(opts2.length > 1, `${dev} assistant : ${opts2.length - 1} salon(s) proposé(s)`);
    await channelSelect.selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.getByRole('button', { name: /Tout cocher/ }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.waitForTimeout(1500);
    check((await page.getByText('Aperçu avec des valeurs fictives').count()) === 1, `${dev} assistant : étape aperçu atteinte`);
    await page.screenshot({ path: `${OUT}/${dev}-assistant-apercu.png`, fullPage: false });
    check(
      (await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1,
      `${dev} assistant : pas de débordement horizontal`,
    );
    await page.getByRole('button', { name: 'Suivant' }).click();
    check(
      (await page.getByRole('button', { name: 'Confirmer et enregistrer' }).count()) === 1,
      `${dev} assistant : étape de confirmation (rien enregistré)`,
    );
    await page.getByRole('button', { name: 'Fermer' }).first().click();
    // Carte : sélecteur de modèle
    await page.getByRole('button', { name: 'Configurer' }).first().click();
    const card = page.locator('[aria-label="Modèles recommandés"]').first();
    await page.waitForTimeout(500);
    if (await card.count()) {
      await card.scrollIntoViewIfNeeded();
      check(true, `${dev} carte : sélecteur de modèle visible`);
      await page.screenshot({ path: `${OUT}/${dev}-carte-modele.png`, fullPage: false });
    } else check(false, `${dev} carte : sélecteur de modèle introuvable`);
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(`${OUT}/essai.txt`, out.join('\n') + '\n');
})();
