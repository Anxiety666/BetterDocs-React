import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

/**
 * Sauvegardes PostgreSQL (phase 13.1) : fonctions pures et E/S de fichiers. L'exécution de pg_dump / pg_restore est dans
 * `scripts/backup.ts`. Rien ici ne se connecte à la base.
 */
export type BackupKind = 'MANUAL' | 'SCHEDULED' | 'PRE_MIGRATION' | 'DRILL';
export const BACKUP_KINDS: readonly BackupKind[] = ['MANUAL', 'SCHEDULED', 'PRE_MIGRATION', 'DRILL'];

export interface BackupManifest {
  version: 1;
  fileName: string;
  kind: BackupKind;
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  encrypted: boolean;
  pgVersion: string;
  migrationsCount: number | null;
  tableCounts: Record<string, number>;
}

/** Nom de fichier sans chemin ni donnée sensible : `robrun-<KIND>-<AAAAMMJJ-HHMMSS>.dump[.enc]`. */
export function backupFileName(kind: BackupKind, at: Date, encrypted: boolean): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${at.getUTCFullYear()}${p(at.getUTCMonth() + 1)}${p(at.getUTCDate())}-${p(at.getUTCHours())}${p(at.getUTCMinutes())}${p(at.getUTCSeconds())}`;
  return `robrun-${kind}-${stamp}.dump${encrypted ? '.enc' : ''}`;
}

const NAME_RE = /^robrun-(MANUAL|SCHEDULED|PRE_MIGRATION|DRILL)-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.dump(\.enc)?$/;

export function parseBackupFileName(name: string): { kind: BackupKind; at: Date; encrypted: boolean } | null {
  const m = NAME_RE.exec(name);
  if (!m) return null;
  const [, kind, y, mo, d, h, mi, s, enc] = m;
  return { kind: kind as BackupKind, at: new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!)), encrypted: Boolean(enc) };
}

export async function sha256File(path: string): Promise<string> {
  const h = createHash('sha256');
  await pipeline(createReadStream(path), h);
  return h.digest('hex');
}

// --- Chiffrement : AES-256-GCM, clé dérivée par scrypt d'une phrase secrète (≥ 32 caractères) ------------------------------
// Format : "RRBK1" | sel(16) | iv(12) | texte chiffré… | étiquette GCM(16)
const MAGIC = Buffer.from('RRBK1');
const SALT = 16;
const IV = 12;
const TAG = 16;
export const MIN_PASSPHRASE = 32;

function deriveKey(pass: string, salt: Buffer): Buffer {
  if (pass.length < MIN_PASSPHRASE) throw new Error(`La clé de chiffrement doit compter au moins ${MIN_PASSPHRASE} caractères.`);
  return scryptSync(pass, salt, 32);
}

export async function encryptFile(src: string, dst: string, pass: string): Promise<void> {
  const salt = randomBytes(SALT);
  const iv = randomBytes(IV);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(pass, salt), iv);
  const out = createWriteStream(dst, { mode: 0o600 });
  out.write(Buffer.concat([MAGIC, salt, iv]));
  await pipeline(createReadStream(src), cipher, out, { end: false });
  out.end(cipher.getAuthTag());
  await new Promise<void>((res, rej) => out.on('finish', res).on('error', rej));
}

export async function decryptFile(src: string, dst: string, pass: string): Promise<void> {
  const fh = await open(src, 'r');
  try {
    const { size } = await fh.stat();
    if (size < MAGIC.length + SALT + IV + TAG) throw new Error('Fichier chiffré trop court ou corrompu.');
    const head = Buffer.alloc(MAGIC.length + SALT + IV);
    await fh.read(head, 0, head.length, 0);
    if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Format de sauvegarde chiffrée inconnu.');
    const tag = Buffer.alloc(TAG);
    await fh.read(tag, 0, TAG, size - TAG);
    const salt = head.subarray(MAGIC.length, MAGIC.length + SALT);
    const iv = head.subarray(MAGIC.length + SALT);
    const decipher = createDecipheriv('aes-256-gcm', deriveKey(pass, salt), iv);
    decipher.setAuthTag(tag);
    try {
      await pipeline(createReadStream(src, { start: head.length, end: size - TAG - 1 }), decipher, createWriteStream(dst, { mode: 0o600 }));
    } catch {
      throw new Error('Déchiffrement impossible : mauvaise clé ou fichier altéré.');
    }
  } finally {
    await fh.close();
  }
}

// --- Rétention (grand-père / père / fils) -------------------------------------------------------------------------------
export interface RetentionPolicy {
  daily: number;
  weekly: number;
  monthly: number;
}
export const DEFAULT_BACKUP_RETENTION: RetentionPolicy = { daily: 7, weekly: 4, monthly: 6 };

export interface RetentionItem {
  name: string;
  kind: BackupKind;
  at: Date;
}

/**
 * Conserve : le plus récent de chacun des `daily` derniers jours, des `weekly` dernières semaines et des `monthly` derniers
 * mois ; toute sauvegarde PRE_MIGRATION de moins de 30 jours ; la toute dernière sauvegarde, toujours. Ne supprime jamais
 * la dernière sauvegarde, ni ne renvoie de suppression si une seule existe.
 */
export function selectRetention(
  items: RetentionItem[],
  policy: RetentionPolicy = DEFAULT_BACKUP_RETENTION,
  now: Date = new Date(),
): { keep: string[]; remove: string[] } {
  const sorted = [...items].sort((a, b) => b.at.getTime() - a.at.getTime());
  const keep = new Set<string>();
  const buckets = (key: (d: Date) => string, count: number) => {
    const seen = new Set<string>();
    for (const it of sorted) {
      const k = key(it.at);
      if (!seen.has(k) && seen.size < count) {
        seen.add(k);
        keep.add(it.name);
      }
    }
  };
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const week = (d: Date) => {
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); // lundi de la semaine
    return t.toISOString().slice(0, 10);
  };
  const month = (d: Date) => d.toISOString().slice(0, 7);
  buckets(day, policy.daily);
  buckets(week, policy.weekly);
  buckets(month, policy.monthly);
  for (const it of sorted) if (it.kind === 'PRE_MIGRATION' && now.getTime() - it.at.getTime() < 30 * 86_400_000) keep.add(it.name);
  if (sorted[0]) keep.add(sorted[0].name);
  return {
    keep: sorted.filter((i) => keep.has(i.name)).map((i) => i.name),
    remove: sorted.filter((i) => !keep.has(i.name)).map((i) => i.name),
  };
}

// --- Garde-fous de restauration ----------------------------------------------------------------------------------------
function dbIdentity(url: string): string {
  const u = new URL(url);
  return `${u.hostname.toLowerCase()}:${u.port || '5432'}/${decodeURIComponent(u.pathname.replace(/^\//, ''))}`;
}

/**
 * Une restauration n'est JAMAIS acceptée vers une base de production : la cible doit être une base distincte de toutes les
 * bases configurées ET porter « test », « restore », « drill » ou « isole » dans son nom. Renvoie `null` si autorisée,
 * sinon la raison du refus.
 */
export function restoreTargetRefusal(targetUrl: string, protectedUrls: (string | undefined)[]): string | null {
  let target: string;
  try {
    target = dbIdentity(targetUrl);
  } catch {
    return 'URL de la base cible invalide.';
  }
  for (const p of protectedUrls) {
    if (!p) continue;
    try {
      if (dbIdentity(p) === target)
        return 'La base cible est une base configurée du projet (production ou développement) : restauration refusée.';
    } catch {
      /* URL protégée illisible : ignorée */
    }
  }
  const dbName = target.slice(target.indexOf('/') + 1).toLowerCase();
  if (!/(test|restore|drill|isole)/.test(dbName)) {
    return 'Le nom de la base cible doit contenir « test », « restore », « drill » ou « isole » : restauration refusée.';
  }
  return null;
}

/** Retire de tout message d'erreur les mots de passe d'URL et la clé de chiffrement. */
export function cleanBackupError(message: string, secrets: (string | undefined)[] = []): string {
  let out = message.replace(/(postgres(?:ql)?:\/\/[^:\s/]+):[^@\s]+@/gi, '$1:***@');
  for (const s of secrets) if (s && s.length >= 8) out = out.split(s).join('***');
  return out.slice(0, 500);
}

/** Variables PG* d'une URL : évite de passer le mot de passe en argument (visible dans la liste des processus). */
export function pgConnEnv(url: string): Record<string, string> {
  const u = new URL(url);
  const out: Record<string, string> = {
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, '')),
  };
  if (u.username) out.PGUSER = decodeURIComponent(u.username);
  if (u.password) out.PGPASSWORD = decodeURIComponent(u.password);
  const ssl = u.searchParams.get('sslmode');
  if (ssl) out.PGSSLMODE = ssl;
  return out;
}
