// 16 groupes de pages × 3 appareils (ordinateur, iPhone SE, Pixel 7), données de DÉMONSTRATION déterministes.
// Seuls les éléments réellement variables sont masqués : heures/dates relatives (<time>, [data-volatile]) et compte à rebours ;
// les animations sont désactivées par Playwright. Capture = première hauteur d'écran (références légères et stables).
import { test, expect } from '@playwright/test';
import { PAGES, PUBLIC_PAGES } from '../lib/pages.mjs';
import { readFileSync } from 'node:fs';
import { DEMO_MEMBER_ID } from '../lib/session.mjs';

// Horloge contrôlée : la date du manifeste (`clock`) fige l'horloge du NAVIGATEUR (dates relatives rendues côté client). `null` = horloge
// réelle, comme pour les références antérieures à 13.2.1. Les dates rendues par le serveur restent masquées ci-dessous.
const MANIFEST = JSON.parse(readFileSync(new URL('./references.manifest.json', import.meta.url), 'utf8'));

const BASE = process.env.BASE || 'http://localhost:3000';
// Les 16 pages demandées (clé = nom court de lib/pages.mjs).
const KEEP = [
  'connexion',
  'accueil',
  'encyclopedie',
  'encyclopedie-armes',
  'fiche-guide',
  'academy',
  'strategy',
  'live',
  'intelligence',
  'membres',
  'profil-membre',
  'classement',
  'finances',
  'banque',
  'operations',
  'admin-automatisation',
  'admin',
  // Phase 13.3.1 : espace PROGRESSION (jeu de démonstration enrichi, voir PROCEDURE.md) — onglets, fiche et administration.
  'progression',
  'progression-accomplissements',
  'progression-defis',
  'progression-titres',
  'progression-objectifs',
  'progression-classements',
  'progression-historique',
  'progression-saisons',
  'admin-progression',
];
const sessions = new Map();
const COMPTE_A_REBOURS = /^\s*(\d{1,2}\s*j\s*)?\d{1,2}\s*h\s*\d{1,2}\s*min(\s*\d{1,2}\s*s)?\s*$/;
// Dates absolues rendues par le serveur (« 14 déc. 2026, 08:14 », « samedi 19 décembre à 08:14 ») : elles dérivent de l'horloge
// à chaque jour ; masquées pour que seule une vraie différence de mise en page fasse échouer la comparaison.
const DATE_TEXTE =
  /(\d{1,2}\s+(janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)[a-zéû.]*\s+\d{4})|((lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\s+\d{1,2}\s+[a-zéû]+)/i;
const list = [...PUBLIC_PAGES, ...PAGES].filter(([, , n]) => KEEP.includes(n));

test.beforeEach(async ({ context }) => {
  if (MANIFEST.clock) await context.clock.setFixedTime(new Date(MANIFEST.clock));
  await context.addInitScript(() => {
    try {
      localStorage.setItem('robrun.guide.v1', 'done');
    } catch {
      /* stockage indisponible */
    }
  });
});

for (const [role, path, name] of list) {
  test(`${name}`, async ({ page, context }, info) => {
    if (role) {
      // Une seule connexion par rôle (cookies réutilisés) : évite la limitation de débit des connexions du faux Discord.
      const saved = sessions.get(role);
      if (saved) await context.addCookies(saved);
      else {
        // Limitation de débit des connexions : en cas d'échec, on attend puis on réessaie (jusqu'à 3 fois).
        for (let essai = 1; essai <= 3; essai += 1) {
          await page.goto(`${BASE}/connexion`);
          await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
          await page.locator(`#as-${role}`).click();
          const ok = await page
            .waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 20000 })
            .then(
              () => true,
              () => false,
            );
          if (ok) break;
          if (essai === 3) throw new Error(`connexion impossible pour le rôle ${role}`);
          await page.waitForTimeout(20000);
        }
        sessions.set(role, await context.cookies());
      }
    }
    await page.goto(`${BASE}${path.replace('@premier', DEMO_MEMBER_ID)}`, { waitUntil: 'domcontentloaded' });
    // L'événement « load » peut rester bloqué sur des images externes (avatars du CDN Discord, refusés par le proxy) : attente plafonnée, jamais d'échec ici.
    await page.waitForLoadState('load', { timeout: 20000 }).catch(() => {});
    await page.waitForFunction(() => !/Chargement|Calcul du solde/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
    for (let i = 0; i < 3; i += 1) {
      try {
        await page.evaluate(() => document.fonts.ready);
        break;
      } catch {
        await page.waitForLoadState('load'); // navigation en cours (redirection) : on réessaie
      }
    }
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {}); // données chargées côté navigateur (ex. banque)
    // Une coupure transitoire du serveur de développement affiche « Connexion impossible » (donnée chargée côté navigateur) : jamais une
    // référence valable. On recharge jusqu'à 2 fois ; si l'erreur persiste, la comparaison échoue (rien n'est masqué).
    for (let i = 0; i < 2 && (await page.getByText('Connexion impossible').count()) > 0; i += 1) {
      await page.reload({ waitUntil: 'load' });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    }
    await page.waitForTimeout(1200);
    await expect(page).toHaveScreenshot(`${name}.png`, {
      stylePath: './visual/stable.css',
      // Seuls éléments réellement variables : heures relatives, squelettes et compte à rebours (ex. « 01 j 10 h 00 min »).
      mask: [
        page.locator('time, [data-volatile], .skeleton'),
        page.locator('span, div, p, td, li').filter({ hasText: COMPTE_A_REBOURS }),
        page.locator('span, p, td, time, div:not(:has(div, p, section, ul, table))').filter({ hasText: DATE_TEXTE }),
      ],
      maskColor: '#808080',
    });
    void info;
  });
}
