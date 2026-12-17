// Régression visuelle EL ZOBIUM — Playwright Test.
// Émulation Chromium des téléphones (taille, ratio, agent, tactile) : ce n'est PAS le moteur WebKit réel d'un iPhone.
// Les références (visual/pages.spec.mjs-snapshots/) ne sont JAMAIS mises à jour automatiquement :
//   - `updateSnapshots: 'none'` : une référence manquante ou différente fait ÉCHOUER le test ;
//   - créer ou accepter des références = action explicite : `npm run visual:update` (revue humaine des images ensuite).
import { defineConfig } from '@playwright/test';
import { DEVICE_OPTS } from './lib/session.mjs';

export default defineConfig({
  testDir: './visual',
  outputDir: './reports/visual-output',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/visual-html', open: 'never' }],
    ['json', { outputFile: 'reports/visual-results.json' }], // lu par `visual-references.mjs review`
  ],
  workers: 1,
  retries: 1, // une seule reprise : absorbe les coupures du serveur de développement (jamais une référence modifiée)
  timeout: 90_000,
  updateSnapshots: 'none',
  snapshotPathTemplate: '{testDir}/__references__/{projectName}/{arg}{ext}',
  expect: {
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css', maxDiffPixelRatio: 0.01, threshold: 0.2 },
  },
  use: {
    baseURL: process.env.BASE || 'http://localhost:3000',
    trace: 'off',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'pc', use: { ...DEVICE_OPTS.pc } },
    { name: 'iphone-se', use: { ...DEVICE_OPTS.se, browserName: 'chromium', defaultBrowserType: 'chromium' } },
    { name: 'pixel-7', use: { ...DEVICE_OPTS.p7, browserName: 'chromium', defaultBrowserType: 'chromium' } },
  ],
});
