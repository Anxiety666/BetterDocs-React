import { chromium, devices } from 'playwright';
import { BASE } from './pages.mjs';

export const DEVICE_OPTS = {
  pc: { viewport: { width: 1440, height: 900 } },
  se: { ...devices['iPhone SE'] },
  p7: { ...devices['Pixel 7'] },
};
export const DEVICE_LABEL = { pc: 'ordinateur', se: 'iPhone SE', p7: 'Pixel 7' };

export async function launch() {
  return chromium.launch();
}

/** Contexte navigateur ; le guide d'accueil est marqué « vu » pour ne pas masquer les pages. Options Playwright ajoutables. */
export async function newContext(browser, device, extra = {}) {
  const ctx = await browser.newContext({ ...DEVICE_OPTS[device], ...extra });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('robrun.guide.v1', 'done');
    } catch {
      /* stockage indisponible */
    }
  });
  return ctx;
}

/** Connexion par le faux Discord de DÉMONSTRATION (jamais un vrai Discord) : #as-<rôle>. */
export async function login(page, role) {
  await page.goto(`${BASE}/connexion`);
  await page.getByRole('link', { name: /Se connecter avec Discord/ }).click();
  await page.locator(`#as-${role}`).click();
  await page.waitForURL(/\/(tableau-de-bord|profil|admin|classement|finances|membres|banque|acces-refuse)/, { timeout: 30000 });
}

/** Remplace « @premier » par l'identifiant d'un membre de la base de DÉMONSTRATION (variable DEMO_MEMBER_ID pour une autre base). */
export const DEMO_MEMBER_ID = process.env.DEMO_MEMBER_ID || 'cmxmxt6q500057d7qs6sk45ef';
export function resolvePath(_page, path) {
  return Promise.resolve(path.replace('@premier', DEMO_MEMBER_ID));
}

export async function settle(page) {
  await page.waitForLoadState('load');
  await page.waitForFunction(() => !/Chargement/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
}
