// Configuration ESLint (format « flat »). Aucune règle n'est désactivée globalement : les seules dérogations sont
// ciblées et justifiées en commentaire à l'endroit où elles s'appliquent.
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/coverage/**',
      '**/next-env.d.ts',
      'package-lock.json',
      // Outillage de développement hors application (paquet autonome `tools/`, jamais copié dans les images Docker).
      'tools/**',
      // Service worker : JavaScript pur servi tel quel (hors projet TypeScript), couvert par `phase136-pwa`.
      'apps/web/public/sw.js',
      'test-support/browser-trial.cjs',
      'test-support/e2e-privacy.cjs',
      'test-support/capture-pages.cjs',
      'test-support/browser-trial-phase3.cjs',
      'test-support/browser-trial-phase3-1.cjs',
      'test-support/browser-trial-phase5.cjs',
      'test-support/browser-trial-phase8.cjs',
      'test-support/browser-trial-phase10.cjs',
      'test-support/browser-trial-phase104.cjs',
      'test-support/browser-trial-phase105.cjs',
      'test-support/browser-trial-phase111.cjs',
      'test-support/ui-audit-phase111.cjs',
      'test-support/capture-phase127.cjs',
      'test-support/capture-phase128.cjs',
      'test-support/capture-phase129.cjs',
      'test-support/capture-phase1291.cjs',
      'test-support/journeys-phase128.cjs',
      'test-support/journeys-phase1291.cjs',
      'test-support/perf-phase1291.cjs',
      'test-support/trial-phase127.cjs',
      'test-support/browser-trial-phase108.cjs',
      'test-support/browser-trial-phase125.cjs',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,

  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Promesses jamais oubliées ni passées là où on attend un retour synchrone (sources classiques de bugs de sécurité :
      // une vérification d'autorisation non attendue = autorisation contournée).
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-unnecessary-condition': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-console': 'error', // journalisation via @robrun/core (createLogger)
      'no-eval': 'error',
      'no-implied-eval': 'error',
    },
  },

  // Fichiers JavaScript de configuration : pas de typage.
  { files: ['**/*.mjs'], ...tseslint.configs.disableTypeChecked },

  // Site : composants React et règles Next.js.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks, '@next/next': nextPlugin },
    settings: { next: { rootDir: 'apps/web' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },

  // Scripts en ligne de commande (diagnostic) : la sortie console EST leur interface.
  {
    files: ['scripts/**/*.ts', 'scripts/**/*.mjs', 'packages/core/src/doctor/**/*.ts', 'railway/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },

  prettier,
);
