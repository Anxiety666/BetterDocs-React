/**
 * Migration protégée (phase 13.1) : sauvegarde PRE_MIGRATION chiffrée et vérifiée, puis `prisma migrate deploy`. Si la
 * sauvegarde ou sa vérification échoue, la migration n'est PAS lancée.
 *
 *   npm run db:migrate:safe
 *
 * Variables : DATABASE_URL (propriétaire), BACKUP_ENCRYPTION_KEY, BACKUP_DIR. Jamais de restauration automatique.
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { cleanBackupError } from '@robrun/core';
import { createBackup, verifyBackup } from '@robrun/core/src/backup/ops';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  const pass = process.env.BACKUP_ENCRYPTION_KEY;
  if (!url) throw new Error('DATABASE_URL est requis.');
  if (!pass) throw new Error('BACKUP_ENCRYPTION_KEY est requis : aucune migration sans sauvegarde chiffrée.');
  const dir = resolve(process.env.BACKUP_DIR ?? 'backups');
  const m = await createBackup({ databaseUrl: process.env.BACKUP_DATABASE_URL ?? url, dir, kind: 'PRE_MIGRATION', passphrase: pass });
  const v = await verifyBackup(resolve(dir, m.fileName), pass);
  if (!v.ok) throw new Error(`Sauvegarde préalable invalide, migration annulée : ${v.problems.join(' ; ')}`);
  process.stdout.write(`Sauvegarde préalable vérifiée : ${m.fileName}\nLancement des migrations…\n`);
  const r = spawnSync('npm', ['run', 'db:migrate:deploy'], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) {
    process.stderr.write(
      `Migration échouée. La sauvegarde ${m.fileName} permet de revenir en arrière (docs/SAUVEGARDES-ET-RESTAURATION.md) : restaurez d'abord dans une base isolée.\n`,
    );
    process.exit(r.status ?? 1);
  }
}

main().catch((e: unknown) => {
  process.stderr.write(`${cleanBackupError(e instanceof Error ? e.message : String(e), [process.env.BACKUP_ENCRYPTION_KEY])}\n`);
  process.exit(1);
});
