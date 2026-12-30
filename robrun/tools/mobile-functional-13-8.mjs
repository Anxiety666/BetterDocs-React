// Recette fonctionnelle mobile (13.8) : BASE=http://localhost:3000 [OUT=dossier] node tools/mobile-functional-13-8.mjs
// Serveur de démonstration + faux Discord uniquement ; ne touche à aucun vrai service.
import { launch, newContext, login, settle } from './lib/session.mjs';
const b = await launch();
const res = [];
const ok = (n, v) => res.push((v ? 'OK  ' : 'KO  ') + n);
for (const dev of ['se', 'p7']) {
  const ctx = await newContext(b, dev, { reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await login(p, 'proprio');
  await p.goto(process.env.BASE + '/tableau-de-bord', { waitUntil: 'domcontentloaded' });
  await settle(p);
  // 1. feuille « Menu »
  await p
    .getByRole('button', { name: /^Menu$/ })
    .click()
    .catch(() => {});
  await p.waitForTimeout(600);
  const dlg = p.getByRole('dialog').first();
  ok(`${dev} feuille Menu ouverte`, await dlg.isVisible().catch(() => false));
  const links = await dlg
    .locator('a')
    .count()
    .catch(() => 0);
  ok(`${dev} feuille Menu: ${links} liens`, links > 5);
  const box = await dlg.boundingBox().catch(() => null);
  const vp = p.viewportSize();
  ok(`${dev} feuille dans l'écran`, !!box && box.x >= -1 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  ok(`${dev} Échap ferme la feuille`, !(await dlg.isVisible().catch(() => false)));
  // 2. recherche
  await p
    .getByRole('button', { name: /rechercher|aller à/i })
    .first()
    .click()
    .catch(() => {});
  await p.waitForTimeout(600);
  const input = p.getByRole('combobox').or(p.getByRole('searchbox')).or(p.locator('dialog input')).first();
  ok(`${dev} recherche: champ visible`, await input.isVisible().catch(() => false));
  await input.fill('arme').catch(() => {});
  await p.waitForTimeout(1500);
  const opts = await p
    .getByRole('option')
    .count()
    .catch(() => 0);
  ok(`${dev} recherche "arme": ${opts} résultats`, opts > 0);
  await p.keyboard.press('Escape');
  // 3. Control Center : un salon puis composeur utilisable
  await p.goto(process.env.BASE + '/admin/discord', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('.dcc-chan', { timeout: 40000 }).catch(() => {});
  await settle(p);
  await p
    .locator('.dcc-chan', { hasText: 'briefing' })
    .first()
    .click()
    .catch(() => {});
  await p.waitForTimeout(2500);
  const ta = p.locator('textarea').first();
  ok(`${dev} CC: composeur visible`, await ta.isVisible().catch(() => false));
  if (await ta.isVisible().catch(() => false)) {
    await ta.fill('essai mobile');
    const tb = await ta.boundingBox();
    ok(`${dev} CC: composeur dans l'écran`, !!tb && tb.y + tb.height <= vp.height + 1 && tb.x >= 0);
  }
  await p.screenshot({ path: `${process.env.OUT ?? '.'}/mob-cc-${dev}.png` });
  // 4. modal d'opération: fermeture avec saisie
  await p.goto(process.env.BASE + '/admin/operations', { waitUntil: 'domcontentloaded' });
  await settle(p);
  await p
    .getByRole('button', { name: /nouvelle opération|créer/i })
    .first()
    .click()
    .catch(() => {});
  await p.waitForTimeout(800);
  const title = p.locator('dialog[open] input').first();
  ok(`${dev} opération: fenêtre ouverte`, await title.isVisible().catch(() => false));
  let confirmed = 0;
  p.on('dialog', async (d) => {
    confirmed++;
    await d.dismiss();
  });
  await title.fill('Titre modifié').catch(() => {});
  await p.keyboard.press('Escape');
  await p.waitForTimeout(600);
  ok(
    `${dev} opération: confirmation avant de perdre la saisie (${confirmed})`,
    confirmed >= 1 && (await p.locator('dialog[open]').count()) === 1,
  );
  await ctx.close();
}
console.log(res.join('\n'));
await b.close();
