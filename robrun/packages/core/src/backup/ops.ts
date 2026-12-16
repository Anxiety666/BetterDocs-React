import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_BACKUP_RETENTION,
  backupFileName,
  cleanBackupError,
  decryptFile,
  encryptFile,
  parseBackupFileName,
  pgConnEnv,
  restoreTargetRefusal,
  selectRetention,
  sha256File,
  type BackupKind,
  type BackupManifest,
  type RetentionPolicy,
} from './index';

/**
 * Exécution des sauvegardes (phase 13.1) : pg_dump / pg_restore / psql. Module serveur, volontairement NON exporté par l'index
 * du cœur (il ne doit jamais être importé par le navigateur). Aucune fonction ne supprime ni n'écrase une base existante,
 * sauf `restoreBackup` vers une base ISOLÉE autorisée par `restoreTargetRefusal`.
 */
interface RunResult {
  stdout: string;
}

function run(cmd: string, args: string[], env: Record<string, string>, secrets: (string | undefined)[]): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: { PATH: process.env.PATH ?? '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    child.on('error', (e) => reject(new Error(cleanBackupError(`${cmd} introuvable ou non exécutable : ${e.message}`, secrets))));
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout });
      else reject(new Error(cleanBackupError(`${cmd} a échoué (code ${code}) : ${stderr.trim() || stdout.trim()}`, secrets)));
    });
  });
}

const COUNT_SQL = `SELECT table_name || '|' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`;

/** Nombre de lignes de chaque table du schéma public (exact, lecture seule). */
export async function tableCounts(databaseUrl: string): Promise<Record<string, number>> {
  const { stdout } = await run('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', COUNT_SQL], pgConnEnv(databaseUrl), []);
  const out: Record<string, number> = {};
  for (const line of stdout.split('\n')) {
    const [name, n] = line.split('|');
    if (name && n !== undefined && n !== '') out[name] = Number(n);
  }
  return out;
}

async function scalar(databaseUrl: string, sql: string): Promise<string | null> {
  try {
    const { stdout } = await run('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql], pgConnEnv(databaseUrl), []);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export interface CreateBackupOptions {
  databaseUrl: string;
  dir: string;
  kind: BackupKind;
  /** Clé de chiffrement (≥ 32 caractères). Sans clé, `allowUnencrypted` doit être vrai. */
  passphrase?: string | undefined;
  allowUnencrypted?: boolean;
  now?: Date;
}

export async function createBackup(opts: CreateBackupOptions): Promise<BackupManifest> {
  const encrypted = Boolean(opts.passphrase);
  if (!encrypted && !opts.allowUnencrypted) {
    throw new Error(
      'Aucune clé de chiffrement (BACKUP_ENCRYPTION_KEY) : sauvegarde refusée. Utilisez --sans-chiffrement uniquement pour un essai avec des données fictives.',
    );
  }
  await mkdir(opts.dir, { recursive: true, mode: 0o700 });
  const at = opts.now ?? new Date();
  const fileName = backupFileName(opts.kind, at, encrypted);
  const finalPath = join(opts.dir, fileName);
  if (existsSync(finalPath)) throw new Error('Une sauvegarde porte déjà ce nom (même seconde) : réessayez.');
  const work = await mkdtemp(join(tmpdir(), 'robrun-bk-'));
  const secrets = [opts.passphrase];
  try {
    const counts = await tableCounts(opts.databaseUrl);
    const raw = join(work, 'dump');
    await run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--file', raw], pgConnEnv(opts.databaseUrl), secrets);
    if (opts.passphrase) await encryptFile(raw, finalPath, opts.passphrase);
    else await writeFile(finalPath, await readFile(raw), { mode: 0o600 });
    const pgVersion = (await run('pg_dump', ['--version'], {}, [])).stdout.trim();
    const migrations = await scalar(opts.databaseUrl, 'SELECT count(*) FROM "_prisma_migrations"');
    const manifest: BackupManifest = {
      version: 1,
      fileName,
      kind: opts.kind,
      createdAt: at.toISOString(),
      sizeBytes: (await stat(finalPath)).size,
      sha256: await sha256File(finalPath),
      encrypted,
      pgVersion,
      migrationsCount: migrations === null ? null : Number(migrations),
      tableCounts: counts,
    };
    await writeFile(`${finalPath}.json`, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
    return manifest;
  } catch (e) {
    await rm(finalPath, { force: true });
    throw new Error(cleanBackupError(e instanceof Error ? e.message : String(e), secrets), { cause: e });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function readManifest(file: string): Promise<BackupManifest> {
  return JSON.parse(await readFile(`${file}.json`, 'utf8')) as BackupManifest;
}

/** Fichier lisible par pg_restore (déchiffré dans un dossier temporaire privé, à supprimer par l'appelant). */
async function plainDump(
  file: string,
  manifest: BackupManifest,
  passphrase: string | undefined,
): Promise<{ path: string; cleanup: () => Promise<void> }> {
  const work = await mkdtemp(join(tmpdir(), 'robrun-bk-'));
  const cleanup = () => rm(work, { recursive: true, force: true });
  if (!manifest.encrypted) return { path: file, cleanup };
  if (!passphrase) {
    await cleanup();
    throw new Error('Sauvegarde chiffrée : la clé BACKUP_ENCRYPTION_KEY est nécessaire.');
  }
  const path = join(work, `plain-${randomBytes(4).toString('hex')}.dump`);
  try {
    await decryptFile(file, path, passphrase);
  } catch (e) {
    await cleanup();
    throw e;
  }
  return { path, cleanup };
}

export interface VerifyResult {
  ok: boolean;
  problems: string[];
  tablesInArchive: number;
}

/** Contrôle d'intégrité SANS toucher à aucune base : empreinte, déchiffrement (authentifié) et lecture de l'archive. */
export async function verifyBackup(file: string, passphrase?: string): Promise<VerifyResult> {
  const problems: string[] = [];
  let tables = 0;
  let manifest: BackupManifest;
  try {
    manifest = await readManifest(file);
  } catch {
    return { ok: false, problems: ['Fichier de description (.json) absent ou illisible.'], tablesInArchive: 0 };
  }
  const size = (await stat(file)).size;
  if (size !== manifest.sizeBytes) problems.push(`Taille différente (attendu ${manifest.sizeBytes}, trouvé ${size}).`);
  if ((await sha256File(file)) !== manifest.sha256) problems.push('Empreinte SHA-256 différente : fichier altéré ou incomplet.');
  if (problems.length === 0) {
    try {
      const plain = await plainDump(file, manifest, passphrase);
      try {
        const { stdout } = await run('pg_restore', ['--list', plain.path], {}, [passphrase]);
        tables = stdout.split('\n').filter((l) => /\sTABLE DATA\s/.test(l)).length;
        if (tables === 0) problems.push('Aucune donnée de table dans l’archive.');
      } finally {
        await plain.cleanup();
      }
    } catch (e) {
      problems.push(cleanBackupError(e instanceof Error ? e.message : String(e), [passphrase]));
    }
  }
  return { ok: problems.length === 0, problems, tablesInArchive: tables };
}

export interface RestoreResult {
  tableCounts: Record<string, number>;
  mismatches: string[];
  appendOnlyTriggers: number;
}

/**
 * Restaure vers une base ISOLÉE déjà créée (vide). Refuse toute base configurée du projet ou dont le nom ne signale pas un
 * essai. Ne crée ni ne supprime de base.
 */
export async function restoreBackup(opts: {
  file: string;
  targetUrl: string;
  passphrase?: string | undefined;
  protectedUrls: (string | undefined)[];
}): Promise<RestoreResult> {
  const refusal = restoreTargetRefusal(opts.targetUrl, opts.protectedUrls);
  if (refusal) throw new Error(refusal);
  const manifest = await readManifest(opts.file);
  const existing = await tableCounts(opts.targetUrl);
  if (Object.values(existing).some((n) => n > 0))
    throw new Error('La base cible contient déjà des données : restauration refusée (utilisez une base vide).');
  const plain = await plainDump(opts.file, manifest, opts.passphrase);
  try {
    await run(
      'pg_restore',
      [
        '--no-owner',
        '--no-privileges',
        '--exit-on-error',
        '--single-transaction',
        '--dbname',
        pgConnEnv(opts.targetUrl).PGDATABASE ?? '',
        plain.path,
      ],
      pgConnEnv(opts.targetUrl),
      [opts.passphrase],
    );
  } finally {
    await plain.cleanup();
  }
  const counts = await tableCounts(opts.targetUrl);
  const mismatches: string[] = [];
  for (const [t, n] of Object.entries(manifest.tableCounts)) {
    if (counts[t] !== n) mismatches.push(`${t} : ${counts[t] ?? 'absente'} ligne(s) restaurée(s) pour ${n} sauvegardée(s)`);
  }
  const trg = await scalar(opts.targetUrl, `SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname LIKE '%append_only%'`);
  return { tableCounts: counts, mismatches, appendOnlyTriggers: Number(trg ?? 0) };
}

export interface ListedBackup {
  name: string;
  kind: BackupKind;
  at: Date;
  encrypted: boolean;
}

export async function listBackups(dir: string): Promise<ListedBackup[]> {
  if (!existsSync(dir)) return [];
  const out: ListedBackup[] = [];
  for (const name of await readdir(dir)) {
    const p = parseBackupFileName(name);
    if (p) out.push({ name, ...p });
  }
  return out.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Supprime (si `apply`) les sauvegardes hors politique de conservation ; renvoie le plan. Conserve toujours la plus récente. */
export async function pruneBackups(
  dir: string,
  policy: RetentionPolicy = DEFAULT_BACKUP_RETENTION,
  apply = false,
  now = new Date(),
): Promise<{ keep: string[]; remove: string[] }> {
  const list = await listBackups(dir);
  const plan = selectRetention(list, policy, now);
  if (apply) {
    for (const n of plan.remove) {
      await rm(join(dir, n), { force: true });
      await rm(join(dir, `${n}.json`), { force: true });
    }
  }
  return plan;
}
