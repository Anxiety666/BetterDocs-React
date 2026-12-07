// Parcours RGPD complet dans un vrai navigateur — manuel, hors CI, sur une base de DÉMONSTRATION (membres fictifs, faux Discord).
// Usage : lancé par un script qui démarre le faux Discord et `next dev` (site connecté avec le rôle PostgreSQL restreint) ;
//         DEMO_OWNER_URL = URL propriétaire de la base de démonstration (uniquement pour antidater une demande : le délai de
//         rétractation de 14 jours ne peut pas être attendu). Ne touche jamais une vraie base ; ne prouve rien sur un vrai Discord.
/* eslint-disable */
const { chromium, devices } = require('playwright');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const BASE = 'http://localhost:3000';
const OUT = path.resolve(process.argv[2] ?? 'docs/captures-phase-6-3');
fs.mkdirSync(OUT, { recursive: true });
const OWNER = process.env.DEMO_OWNER_URL;
if (!OWNER || !/test/i.test(OWNER)) throw new Error('DEMO_OWNER_URL (base dont le nom contient « test ») est requis');

const SUBJECT = '820000000000000002'; // « Ombre » (membre fictif, a des contributions de démonstration)
const results = [];
const check = (label, ok, extra = '') => {
  results.push({ label, ok });
  console.log(`${ok ? 'OK ' : 'ÉCHEC'} ${label}${extra ? ` — ${extra}` : ''}`);
};
const sql = (q) => {
  const r = spawnSync('psql', [OWNER, '-Atq', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`SQL: ${r.stderr}`);
  return r.stdout.trim();
};

async function login(browser, who, opts = { viewport: { width: 1440, height: 900 } }) {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(`${BASE}/connexion`);
  await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
  await page.locator(`#as-${who}`).click();
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/);
  return { ctx, page };
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (page, label) =>
    page.on('console', (m) => {
      if (m.type() === 'error' && !/cdn\.discordapp\.com|Failed to load resource/.test(m.text())) errors.push(`${label}: ${m.text()}`);
    });

  // Totaux AVANT (intégrité financière).
  const before = sql(`SELECT coalesce(sum(amount),0) || '/' || count(*) FROM "Contribution"`);
  const beforeTreasury = sql(`SELECT coalesce(sum(amount),0) || '/' || count(*) FROM "TreasuryEntry"`);

  // 1. Le membre consulte, exporte, demande l'effacement.
  const m = await login(browser, 'membre');
  watch(m.page, 'membre');
  await m.page.goto(`${BASE}/profil`, { waitUntil: 'networkidle' });
  await m.page.locator('#mes-donnees').scrollIntoViewIfNeeded();
  await m.page.screenshot({ path: path.join(OUT, 'profil-mes-donnees-bureau.png'), fullPage: true });
  const exp = await m.page.evaluate(async () => {
    const r = await fetch('/api/privacy/export');
    return { status: r.status, text: await r.text(), disp: r.headers.get('content-disposition') };
  });
  check('export JSON : 200 en pièce jointe', exp.status === 200 && /attachment/.test(exp.disp ?? ''));
  const data = JSON.parse(exp.text);
  check('export : contient le membre', exp.text.includes(SUBJECT));
  check('export : aucun autre membre identifié', !exp.text.includes('820000000000000008') && !exp.text.includes('900000000000000001'));
  void data;
  await m.page.selectOption('#pd-type', 'ERASURE');
  await m.page.fill('#pd-msg', 'Je souhaite quitter le clan et effacer mes données.');
  await m.page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await m.page.getByRole('button', { name: /Confirmer la demande d’effacement/ }).waitFor();
  await m.page.screenshot({ path: path.join(OUT, 'profil-effacement-confirmation-bureau.png') });
  await m.page.getByRole('button', { name: /Confirmer la demande d’effacement/ }).click();
  await m.page.waitForTimeout(1500);
  const reqId = sql(`SELECT id FROM "PrivacyRequest" WHERE "subjectDiscordId" = '${SUBJECT}' AND type = 'ERASURE'`);
  check('demande d’effacement créée (reçue)', reqId.length > 5);
  const cool = sql(`SELECT "executeAfter" > now() + interval '13 days' FROM "PrivacyRequest" WHERE id = '${reqId}'`);
  check('délai de rétractation de 14 jours imposé par la base', cool === 't');
  await m.page.reload({ waitUntil: 'networkidle' });
  await m.page.screenshot({ path: path.join(OUT, 'profil-suivi-demande-bureau.png'), fullPage: true });
  await m.ctx.close();

  // Téléphone : section personnelle.
  const mm = await login(browser, 'membre', { ...devices['iPhone 13'] });
  watch(mm.page, 'membre-mobile');
  await mm.page.goto(`${BASE}/profil`, { waitUntil: 'networkidle' });
  const ov1 = await mm.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('téléphone : pas de défilement horizontal (Mes données)', ov1 <= 1, `${ov1}px`);
  await mm.page.locator('#mes-donnees').scrollIntoViewIfNeeded();
  await mm.page.screenshot({ path: path.join(OUT, 'profil-mes-donnees-telephone.png'), fullPage: true });
  await mm.ctx.close();

  // 2. Deux administrateurs distincts valident ; la première validation ne suffit pas.
  const approve = async (who, label) => {
    const a = await login(browser, who);
    watch(a.page, label);
    await a.page.goto(`${BASE}/admin/confidentialite`, { waitUntil: 'networkidle' });
    if (who === 'proprio') await a.page.screenshot({ path: path.join(OUT, 'admin-confidentialite-bureau.png'), fullPage: true });
    await a.page.getByRole('button', { name: 'Valider l’effacement' }).first().click();
    await a.page.locator('#pa-just').fill('Demande légitime, identité vérifiée par le contact.');
    await a.page.getByRole('button', { name: 'Valider', exact: true }).click();
    await a.page.waitForTimeout(1500);
    return a;
  };
  const a1 = await approve('proprio', 'admin1');
  check('1 validation : demande pas encore approuvée', sql(`SELECT status FROM "PrivacyRequest" WHERE id = '${reqId}'`) !== 'APPROVED');
  await a1.ctx.close();
  const a2 = await approve('fondateur', 'admin2');
  check('2 validations distinctes : demande approuvée', sql(`SELECT status FROM "PrivacyRequest" WHERE id = '${reqId}'`) === 'APPROVED');
  check(
    'validations signées (attestation HMAC en base)',
    sql(`SELECT count(*) FROM "PrivacyRequestApproval" WHERE "requestId" = '${reqId}' AND attestation ~ '^[0-9a-f]{64}$'`) === '2',
  );
  await a2.ctx.close();

  // 3. Délai de rétractation : exécution refusée tant qu'il court ; on l'antidate ensuite (démonstration uniquement).
  const ex1 = await login(browser, 'proprio');
  watch(ex1.page, 'exec1');
  await ex1.page.goto(`${BASE}/admin/confidentialite`, { waitUntil: 'networkidle' });
  const hasExec = await ex1.page.getByRole('button', { name: 'Exécuter l’effacement' }).count();
  check('exécution non proposée pendant le délai de rétractation', hasExec === 0);
  check('membre toujours présent pendant le délai', sql(`SELECT count(*) FROM "User" WHERE "discordId" = '${SUBJECT}'`) === '1');
  await ex1.ctx.close();
  sql(`ALTER TABLE "PrivacyRequest" DISABLE TRIGGER "PrivacyRequest_guard"`);
  sql(
    `UPDATE "PrivacyRequest" SET "receivedAt" = now() - interval '15 days', "executeAfter" = now() - interval '1 day' WHERE id = '${reqId}'`,
  );
  sql(`ALTER TABLE "PrivacyRequest" ENABLE TRIGGER "PrivacyRequest_guard"`);

  // 4. Simulation puis exécution.
  const ex = await login(browser, 'proprio');
  watch(ex.page, 'exec');
  await ex.page.goto(`${BASE}/admin/confidentialite`, { waitUntil: 'networkidle' });
  await ex.page.getByRole('button', { name: 'Simuler l’effacement' }).first().click();
  await ex.page.waitForTimeout(1200);
  await ex.page.screenshot({ path: path.join(OUT, 'admin-simulation-bureau.png') });
  check('simulation sans effet', sql(`SELECT count(*) FROM "User" WHERE "discordId" = '${SUBJECT}'`) === '1');
  await ex.page
    .getByRole('button', { name: /Fermer|Retour/ })
    .first()
    .click();
  await ex.page.getByRole('button', { name: 'Exécuter l’effacement' }).first().click();
  await ex.page.screenshot({ path: path.join(OUT, 'admin-execution-bureau.png') });
  await ex.page.getByRole('button', { name: 'Exécuter définitivement' }).click();
  await ex.page.waitForTimeout(2500);
  await ex.ctx.close();

  check('effacement : fiche membre supprimée', sql(`SELECT count(*) FROM "User" WHERE "discordId" = '${SUBJECT}'`) === '0');
  check(
    'effacement : plus aucun identifiant du membre dans les contributions',
    sql(`SELECT count(*) FROM "Contribution" WHERE "memberDiscordId" = '${SUBJECT}' OR "recordedByDiscordId" = '${SUBJECT}'`) === '0',
  );
  check(
    'effacement : contributions rattachées à un pseudonyme',
    Number(sql(`SELECT count(*) FROM "Contribution" WHERE "memberDiscordId" ~ '^anon_[0-9a-f]{32}$'`)) > 0,
  );
  check(
    'intégrité : total et nombre de contributions inchangés',
    sql(`SELECT coalesce(sum(amount),0) || '/' || count(*) FROM "Contribution"`) === before,
    before,
  );
  check(
    'intégrité : trésorerie inchangée',
    sql(`SELECT coalesce(sum(amount),0) || '/' || count(*) FROM "TreasuryEntry"`) === beforeTreasury,
    beforeTreasury,
  );
  check('exclusion enregistrée', sql(`SELECT count(*) FROM "PrivacyExclusion" WHERE "discordId" = '${SUBJECT}'`) === '1');
  check('demande terminée', sql(`SELECT status FROM "PrivacyRequest" WHERE id = '${reqId}'`) === 'COMPLETED');
  check('historique des traitements écrit', Number(sql(`SELECT count(*) FROM "PrivacyLog" WHERE kind = 'erasure.executed'`)) === 1);

  // 5. Le membre n'est PAS recréé par une reconnexion (il reste sur le serveur Discord).
  const back = await browser.newContext();
  const bp = await back.newPage();
  await bp.goto(`${BASE}/connexion`);
  await bp.getByRole('link', { name: /Se connecter avec Discord/ }).click();
  await bp.locator('#as-membre').click();
  await bp.waitForURL(/acces-refuse/, { timeout: 30000 });
  check(
    'reconnexion refusée (« données effacées »), sans recréation',
    /donnees-effacees/.test(bp.url()) && sql(`SELECT count(*) FROM "User" WHERE "discordId" = '${SUBJECT}'`) === '0',
  );
  await bp.screenshot({ path: path.join(OUT, 'acces-refuse-effacement-bureau.png') });
  await back.close();

  // 6. Réglages : proposition d'activation d'une purge + simulation + confirmation explicite par un AUTRE administrateur.
  const p1 = await login(browser, 'proprio');
  watch(p1.page, 'purge1');
  await p1.page.goto(`${BASE}/admin/confidentialite`, { waitUntil: 'networkidle' });
  await p1.page.locator('#pa-ipRetentionDays').fill('30');
  await p1.page.getByRole('checkbox', { name: 'Activée' }).first().check();
  await p1.page.getByRole('button', { name: 'Proposer ces réglages' }).click();
  await p1.page.waitForTimeout(1500);
  await p1.page.reload({ waitUntil: 'networkidle' });
  await p1.page.screenshot({ path: path.join(OUT, 'admin-purges-proposition-bureau.png'), fullPage: true });
  check('proposition créée, purge toujours désactivée', sql(`SELECT "purgeIpEnabled" FROM "PrivacySettings"`) === 'f');
  const selfDisabled = await p1.page.getByRole('button', { name: 'Confirmer', exact: true }).isDisabled();
  check('le proposant ne peut pas confirmer', selfDisabled);
  await p1.ctx.close();

  const p2 = await login(browser, 'fondateur');
  watch(p2.page, 'purge2');
  await p2.page.goto(`${BASE}/admin/confidentialite`, { waitUntil: 'networkidle' });
  const needsAck = await p2.page.getByText('Simulation (rien n’a encore été supprimé)').count();
  check('simulation affichée avant confirmation', needsAck === 1);
  await p2.page.screenshot({ path: path.join(OUT, 'admin-purges-confirmation-bureau.png'), fullPage: true });
  const ackBox = p2.page.getByRole('checkbox', { name: /Je confirme explicitement/ });
  if (await ackBox.count()) {
    check(
      'confirmation bloquée tant que la simulation n’est pas reconnue',
      await p2.page.getByRole('button', { name: 'Confirmer', exact: true }).isDisabled(),
    );
    await ackBox.check();
  }
  await p2.page.getByRole('button', { name: 'Confirmer', exact: true }).click();
  await p2.page.waitForTimeout(1500);
  check(
    'purge activée après confirmation d’un second administrateur (base de démonstration)',
    sql(`SELECT "purgeIpEnabled" FROM "PrivacySettings"`) === 't',
  );
  await p2.ctx.close();

  // 7. Téléphone : administration.
  const am = await login(browser, 'proprio', { ...devices['iPhone 13'] });
  watch(am.page, 'admin-mobile');
  await am.page.goto(`${BASE}/admin/confidentialite`, { waitUntil: 'networkidle' });
  const ov2 = await am.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('téléphone : pas de défilement horizontal (administration)', ov2 <= 1, `${ov2}px`);
  await am.page.screenshot({ path: path.join(OUT, 'admin-confidentialite-telephone.png'), fullPage: true });
  await am.ctx.close();

  await browser.close();
  fs.writeFileSync(path.join(OUT, 'erreurs.txt'), errors.length ? errors.join('\n') : 'aucune erreur de console\n');
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} contrôles réussis ; erreurs console : ${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
