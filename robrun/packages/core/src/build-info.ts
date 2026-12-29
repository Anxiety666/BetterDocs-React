import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ROBRUN_VERSION } from './version';

const SHA = /^[0-9a-f]{7,40}$/i;

/**
 * Commit de la version qui tourne : variable de l'hébergeur (Railway, `GIT_COMMIT_SHA`) sinon lecture du dossier `.git` (installation
 * Windows par `git`). Lecture seule, jamais un secret ; toute erreur = `null` (la version reste affichée sans commit).
 */
export function currentCommit(startDir: string = process.cwd(), env: NodeJS.ProcessEnv = process.env): string | null {
  const fromEnv = env.RAILWAY_GIT_COMMIT_SHA ?? env.GIT_COMMIT_SHA ?? '';
  if (SHA.test(fromEnv)) return fromEnv.toLowerCase();
  try {
    let dir = resolve(startDir);
    for (let i = 0; i < 8; i += 1) {
      const gitDir = join(dir, '.git');
      if (existsSync(gitDir)) {
        const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
        if (SHA.test(head)) return head.toLowerCase();
        const m = /^ref:\s*(refs\/[\w./-]+)$/.exec(head);
        if (!m?.[1] || m[1].includes('..')) return null;
        const refFile = join(gitDir, m[1]);
        if (existsSync(refFile)) {
          const sha = readFileSync(refFile, 'utf8').trim();
          return SHA.test(sha) ? sha.toLowerCase() : null;
        }
        const packed = join(gitDir, 'packed-refs');
        if (existsSync(packed)) {
          for (const line of readFileSync(packed, 'utf8').split('\n')) {
            const [sha, name] = line.trim().split(' ');
            if (name === m[1] && sha && SHA.test(sha)) return sha.toLowerCase();
          }
        }
        return null;
      }
      const up = dirname(dir);
      if (up === dir) break;
      dir = up;
    }
  } catch {
    return null;
  }
  return null;
}

/** Version publiée par le bot (≤ 40 caractères) : `0.2.0+abc1234`. */
export function buildLabel(commit: string | null = currentCommit()): string {
  return commit ? `${ROBRUN_VERSION}+${commit.slice(0, 7)}` : ROBRUN_VERSION;
}

/** `true` si les deux versions publiées désignent le même code (numéro puis, s'ils sont connus des deux côtés, commit). */
export function sameBuild(webCommit: string | null, botVersion: string | null): boolean {
  if (!botVersion) return true;
  const [base, commit] = botVersion.split('+');
  if (base !== ROBRUN_VERSION) return false;
  if (commit && webCommit && !webCommit.toLowerCase().startsWith(commit.toLowerCase())) return false;
  return true;
}
