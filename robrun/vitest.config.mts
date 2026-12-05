import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      'server-only': path.resolve(import.meta.dirname, 'test-support/server-only-stub.ts'),
      '@': path.resolve(import.meta.dirname, 'apps/web/src'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    globalSetup: ['test-support/global-setup.ts'],
    // Les tests d'intégration partagent une même base PostgreSQL : exécution séquentielle.
    fileParallelism: false,
    testTimeout: 20_000,
    env: { NODE_ENV: 'test' },
  },
});
