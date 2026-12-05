import { execSync } from 'node:child_process';
import path from 'node:path';

/**
 * Prépare la base PostgreSQL de test (migrations réelles). Garde-fou : le nom de la base DOIT contenir « test »,
 * car les tests vident les tables.
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL est requis (ex. postgresql://robrun:robrun_dev@localhost:5432/robrun_test). Les tests d'intégration utilisent une vraie base PostgreSQL.",
    );
  }
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!/test/i.test(dbName)) throw new Error(`Refus : la base de test « ${dbName} » doit contenir « test » dans son nom.`);
  process.env.DATABASE_URL = url;
  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '../packages/db'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
