#!/usr/bin/env node
// Captures de l'interface conversationnelle (phase 13.2.1) : 12 scénarios × ordinateur / iPhone SE / Pixel 7.
//   node capture-assistant.mjs --out=<dossier> [--base=http://localhost:3000] [--devices=pc,se,p7] [--only=1,2,…]
// SERVEUR DE DÉMONSTRATION UNIQUEMENT : faux Discord, membres fictifs, base copiée, fournisseur LLM SIMULÉ (LLM_SIMULATED=on, aucun réseau).
// Toute réponse reformulée par le fournisseur simulé porte l'étiquette « (simulation, aucun vrai modèle) » : elle ne mesure aucune IA réelle.
// Les états d'erreur (12) sont PROVOQUÉS dans le navigateur en interceptant la requête : le serveur n'est pas modifié.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, newContext, login, settle, DEVICE_LABEL } from './lib/session.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const OUT = path.resolve(arg('out', 'reports/assistant-captures'));
const BASE = arg('base', 'http://localhost:3000');
const DEVICES = arg('devices', 'pc,se,p7').split(',');
const ONLY = arg('only', '') ? arg('only', '').split(',').map(Number) : null;
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error('--base : localhost uniquement');
process.env.BASE = BASE;
fs.mkdirSync(OUT, { recursive: true });

const DB = arg('db', 'postgresql://robrun:robrun_dev@localhost:5432/robrun_shots_test');
if (!/\/[a-z_]*test[a-z_]*$/.test(DB) || !/@localhost/.test(DB))
  throw new Error('--db : base locale dont le nom contient « test » uniquement');
/** Remet à zéro mémoire, conversations et signalements de la base de DÉMONSTRATION entre deux scénarios (déterminisme). */
function resetState() {
  execFileSync('psql', [
    DB,
    '-qc',
    'DELETE FROM "AssistantPreference"; DELETE FROM "AssistantConversation"; DELETE FROM "AssistantFeedback";',
  ]);
}
async function showHistory(page) {
  const b = page.getByRole('button', { name: /^Historique \(/ });
  if ((await b.count()) && (await b.isVisible())) await b.click();
  await page.waitForTimeout(400);
}

const PAGE = `${BASE}/zobium-intelligence`;
const log = [];

async function open(ctx) {
  resetState();
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(PAGE, { waitUntil: 'load' });
  await settle(page);
  return page;
}
async function ask(page, q) {
  const before = await page.locator('h3.display').count();
  await page.getByPlaceholder('Posez votre question').fill(q);
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await page.waitForFunction((n) => document.querySelectorAll('h3.display').length > n, before, { timeout: 45000 }).catch(() => {});
  await page.waitForFunction(() => !/consulte l’encyclopédie/.test(document.body.innerText), null, { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(700);
}
const full = (page, file) => page.screenshot({ path: file, fullPage: true });

const SCENARIOS = [
  [
    1,
    'conversation-simple',
    async (page, file) => {
      await ask(page, 'Comment fonctionne la prison ?');
      await full(page, file);
    },
  ],
  [
    2,
    'conversation-complexe',
    async (page, file) => {
      await ask(page, 'Quelle arme acheter avec 50 000 $ ?');
      await ask(page, 'Et si on joue à 3 ?');
      await full(page, file);
    },
  ],
  [
    3,
    'comparaison-equipements',
    async (page, file) => {
      await ask(page, 'Compare ORDR-12 Mk3 et Harris 500 Mk3');
      await full(page, file);
    },
  ],
  [
    4,
    'recommandation-personnalisee',
    async (page, file) => {
      await ask(page, "J'ai 100 000 $ et je suis débutant : que me conseilles-tu ?");
      await full(page, file);
    },
  ],
  [
    5,
    'composition-equipe',
    async (page, file) => {
      await ask(page, 'Quelle composition d’équipe à 3 joueurs pour le braquage Art Gallery ?');
      await full(page, file);
    },
  ],
  [
    6,
    'reponse-avec-sources',
    async (page, file) => {
      await ask(page, 'Quelles clés faut-il garder ?');
      const sources = page.getByRole('heading', { name: /Sources consultables/ });
      if (await sources.count()) await sources.first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: file, fullPage: false });
    },
  ],
  [
    7,
    'preparation-operation',
    async (page, file) => {
      await ask(page, 'Quelle composition d’équipe à 3 joueurs pour le braquage Art Gallery ?');
      const link = page.getByRole('link', { name: /Préparer une opération/ }).first();
      if (!(await link.count())) throw new Error('lien « Préparer une opération » absent');
      await link.click();
      await settle(page);
      await full(page, file);
    },
  ],
  [
    8,
    'historique-conversations',
    async (page, file) => {
      await showHistory(page);
      const box = page.getByLabel(/Enregistrer mon historique/);
      if (!(await box.isChecked())) await box.check();
      await page.waitForTimeout(800);
      await ask(page, 'Quels sont les risques de la prison ?');
      await page.waitForTimeout(800);
      await page.reload({ waitUntil: 'load' });
      await settle(page);
      await showHistory(page);
      await full(page, file);
    },
  ],
  [
    9,
    'gestion-preferences',
    async (page, file) => {
      await ask(page, "J'ai 100 000 $ et on est 3 joueurs");
      await showHistory(page);
      const mem = page.locator('[aria-label="Ma mémoire"]');
      await mem.scrollIntoViewIfNeeded();
      await mem.screenshot({ path: file });
    },
  ],
  [
    10,
    'centre-admin-llm',
    async (page, file) => {
      await page.goto(`${BASE}/admin/encyclopedie`, { waitUntil: 'load' });
      await settle(page);
      const sec = page.locator('section', { has: page.locator('#llm-title') }).first();
      await sec.scrollIntoViewIfNeeded();
      await sec.screenshot({ path: file });
    },
  ],
  [
    11,
    'quotas-et-plafonds',
    async (page, file) => {
      await page.goto(`${BASE}/admin/encyclopedie`, { waitUntil: 'load' });
      await settle(page);
      const f = page.getByText('Plafond mensuel global', { exact: false }).first();
      await f.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy(0, -80));
      await page.waitForTimeout(300);
      await page.screenshot({ path: file, fullPage: false });
      const q = page.getByText('Quota par jour', { exact: false }).first();
      if (await q.count()) {
        await q.scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollBy(0, -120));
        await page.waitForTimeout(300);
        await page.screenshot({ path: file.replace('.png', '-fournisseur.png'), fullPage: false });
      }
    },
  ],
  [
    12,
    'etats-erreur-indisponibilite',
    async (page, file) => {
      const cases = [
        [
          'service-indisponible',
          (r) =>
            r.fulfill({
              status: 503,
              contentType: 'application/json',
              body: JSON.stringify({
                erreur: 'indisponible',
                message: 'L’assistant est momentanément indisponible. Réessayez dans quelques minutes.',
              }),
            }),
        ],
        [
          'limite-atteinte',
          (r) =>
            r.fulfill({
              status: 429,
              contentType: 'application/json',
              body: JSON.stringify({ erreur: 'limite', message: 'Trop de questions en peu de temps : patientez une minute.' }),
            }),
        ],
        ['reseau-coupe', (r) => r.abort('failed')],
      ];
      for (const [name, handler] of cases) {
        await page.route('**/api/assistant/ask', handler);
        await page.getByPlaceholder('Posez votre question').fill('Quelle arme acheter avec 50 000 $ ?');
        await page.getByRole('button', { name: 'Envoyer' }).click();
        await page.waitForTimeout(1500);
        await full(page, file.replace('.png', `-${name}.png`));
        await page.unroute('**/api/assistant/ask');
      }
    },
  ],
];

const browser = await launch();
for (const dev of DEVICES) {
  const ctx = await newContext(browser, dev, { reducedMotion: 'reduce', locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: 'dark' });
  const first = await ctx.newPage();
  await login(first, 'proprio');
  await first.close();
  for (const [n, name, run] of SCENARIOS) {
    if (ONLY && !ONLY.includes(n)) continue;
    const file = path.join(OUT, `${String(n).padStart(2, '0')}-${name}-${dev}.png`);
    const page = await open(ctx);
    try {
      await run(page, file);
      log.push({ device: dev, scenario: n, name, ok: true });
      console.log('ok', DEVICE_LABEL[dev].padEnd(11), n, name);
    } catch (e) {
      log.push({ device: dev, scenario: n, name, ok: false, cause: String(e.message).split('\n')[0].slice(0, 160) });
      console.log('ÉCHEC', DEVICE_LABEL[dev], n, name, String(e.message).split('\n')[0].slice(0, 120));
    }
    await page.close();
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'capture.log.json'), JSON.stringify(log, null, 2));
