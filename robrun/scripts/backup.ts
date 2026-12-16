/**
 * Sauvegardes PostgreSQL (phase 13.1). Aucune écriture sur la base source ; la restauration n'est possible que vers une base
 * ISOLÉE (nom contenant test/restore/drill/isole, distincte des bases configurées, vide).
 *
 *   npm run backup -- create  [--kind=MANUAL|SCHEDULED|PRE_MIGRATION] [--dir=backups] [--sans-chiffrement]
 *   npm run backup -- verify  <fichier>
 *   npm run backup -- restore <fichier> --cible=<url d'une base isolée vide>
 *   npm run backup -- list    [--dir=backups]
 *   npm run backup -- prune   [--dir=backups] [--appliquer]      (sans --appliquer : simulation)
 *
 * Variables : BACKUP_DATABASE_URL (sinon DATABASE_URL ; le propriétaire ou un rôle `pg_read_all_data`), BACKUP_ENCRYPTION_KEY
 * (≥ 32 caractères, JAMAIS dans le dépôt), BACKUP_DIR. Voir docs/SAUVEGARDES-ET-RESTAURATION.md.
 */
import { resolve } from 'node:path';
import { BACKUP_KINDS, cleanBackupError, type BackupKind } from '@robrun/core';
import { createBackup, listBackups, pruneBackups, readManifest, restoreBackup, verifyBackup } from '@robrun/core/src/backup/ops';
import { createPrisma } from '@robrun/db';

const [command, ...rest] = process.argv.slice(2);
const flag = (n: string) => rest.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const has = (n: string) => rest.includes(`--${n}`);
const positional = rest.find((a) => !a.startsWith('--'));
const dir = resolve(flag('dir') ?? process.env.BACKUP_DIR ?? 'backups');
const pass = process.env.BACKUP_ENCRYPTION_KEY;
const sourceUrl = process.env.BACKUP_DATABASE_URL ?? process.env.DATABASE_URL;

function fail(msg: string): never {
  process.stderr.write(`${cleanBackupError(msg, [pass])}\n`);
  process.exit(1);
}

/** Historique en base : meilleur effort, jamais bloquant (la sauvegarde existe déjà sur disque). */
async function record(fn: (p: ReturnType<typeof createPrisma>) => Promise<void>): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const prisma = createPrisma(url, { silent: true });
  try {
    await fn(prisma);
  } catch (e) {
    process.stderr.write(`(historique en base non mis à jour : ${cleanBackupError(e instanceof Error ? e.message : String(e), [pass])})\n`);
  } finally {
    await prisma.$disconnect();
  }
}

async function main(): Promise<void> {
  if (command === undefined) fail('Commandes : create | verify | restore | list | prune (voir l’en-tête du script).');
  switch (command) {
    case 'create': {
      if (!sourceUrl) fail('BACKUP_DATABASE_URL ou DATABASE_URL est requis.');
      const kind = (flag('kind') ?? 'MANUAL') as BackupKind;
      if (!BACKUP_KINDS.includes(kind)) fail(`Type inconnu : ${kind}`);
      const startedAt = new Date();
      try {
        const m = await createBackup({ databaseUrl: sourceUrl, dir, kind, passphrase: pass, allowUnencrypted: has('sans-chiffrement') });
        process.stdout.write(
          `Sauvegarde créée : ${m.fileName} (${m.sizeBytes} octets, ${m.encrypted ? 'chiffrée' : 'NON chiffrée'}, SHA-256 ${m.sha256.slice(0, 12)}…)\n`,
        );
        await record(async (p) => {
          await p.backupRecord.create({
            data: {
              kind,
              status: 'OK',
              startedAt,
              finishedAt: new Date(),
              sizeBytes: BigInt(m.sizeBytes),
              sha256: m.sha256,
              encrypted: m.encrypted,
              fileName: m.fileName,
              pgVersion: m.pgVersion,
              migrationsCount: m.migrationsCount,
              tableCounts: m.tableCounts,
              createdBy: 'script',
            },
          });
        });
      } catch (e) {
        const msg = cleanBackupError(e instanceof Error ? e.message : String(e), [pass]);
        await record(async (p) => {
          await p.backupRecord.create({
            data: { kind, status: 'FAILED', startedAt, finishedAt: new Date(), encrypted: Boolean(pass), error: msg, createdBy: 'script' },
          });
        });
        fail(msg);
      }
      return;
    }
    case 'verify': {
      if (!positional) fail('Indiquez le fichier à vérifier.');
      const file = resolve(positional);
      const r = await verifyBackup(file, pass);
      if (!r.ok) fail(`Sauvegarde NON valide :\n- ${r.problems.join('\n- ')}`);
      process.stdout.write(`Sauvegarde valide (${r.tablesInArchive} tables lisibles, empreinte conforme).\n`);
      const m = await readManifest(file);
      await record(async (p) => {
        await p.backupRecord.updateMany({
          where: { fileName: m.fileName, sha256: m.sha256 },
          data: { verifiedAt: new Date(), verifyOk: true },
        });
      });
      return;
    }
    case 'restore': {
      const target = flag('cible');
      if (!positional || !target) fail('Usage : restore <fichier> --cible=<url d’une base isolée vide>');
      const r = await restoreBackup({
        file: resolve(positional),
        targetUrl: target,
        passphrase: pass,
        protectedUrls: [process.env.DATABASE_URL, process.env.BACKUP_DATABASE_URL, process.env.BOT_DATABASE_URL],
      });
      process.stdout.write(
        `Restauration terminée : ${Object.keys(r.tableCounts).length} tables, ${r.mismatches.length} écart(s), ${r.appendOnlyTriggers} déclencheur(s) d’immuabilité.\n`,
      );
      for (const m of r.mismatches) process.stdout.write(`  écart : ${m}\n`);
      if (r.mismatches.length > 0) process.exitCode = 2;
      return;
    }
    case 'list': {
      for (const b of await listBackups(dir))
        process.stdout.write(`${b.name}  ${b.kind}  ${b.at.toISOString()}  ${b.encrypted ? 'chiffrée' : 'NON chiffrée'}\n`);
      return;
    }
    case 'prune': {
      const plan = await pruneBackups(dir, undefined, has('appliquer'));
      process.stdout.write(
        `${has('appliquer') ? 'Supprimées' : 'À supprimer (simulation)'} : ${plan.remove.length} · conservées : ${plan.keep.length}\n`,
      );
      for (const n of plan.remove) process.stdout.write(`  - ${n}\n`);
      return;
    }
    default:
      fail('Commandes : create | verify | restore | list | prune (voir l’en-tête du script).');
  }
}

main().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
