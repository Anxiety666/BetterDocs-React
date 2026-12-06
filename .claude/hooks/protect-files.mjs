#!/usr/bin/env node
// Hook PreToolUse (Edit | Write | MultiEdit | NotebookEdit | Bash) : protège contre les modifications ACCIDENTELLES.
// Entrée : JSON sur stdin. Sortie : code 2 + message sur stderr = blocage ; code 0 = aucune objection.
// LIMITES : ce n'est PAS une frontière de sécurité (voir .claude/hooks/README.md). Échec fermé si l'entrée est illisible.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { posix } from 'node:path';

/** Normalise un chemin Windows ou Linux : « / », sans « . »/« .. », sans barre finale. */
export function normalizePath(raw) {
  let p = String(raw).trim().replace(/\\/g, '/').replace(/\/+/g, '/');
  p = posix.normalize(p);
  return p.length > 1 ? p.replace(/\/$/, '') : p;
}

const SECRET_BASENAME = [
  /^\.env(\..+)?$/i, // .env, .env.local, .env.production…
  /\.(pem|key|p12|pfx|jks)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /^\.(netrc|npmrc|pgpass)$/i,
  /^credentials(\..+)?\.json$/i,
  /^service-account.*\.json$/i,
  /^secrets?\.(json|ya?ml|toml|env|txt|ini)$/i,
];
const ALLOWED_BASENAME = /^\.env\.example$/i;

/** Liste (mise en cache) des fichiers validés dans HEAD ; `null` si git est indisponible (=> on bloque par prudence). */
let headFiles;
function committedFiles(projectDir) {
  if (headFiles !== undefined) return headFiles;
  try {
    headFiles = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], {
      cwd: projectDir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    }).split('\n').map((l) => l.toLowerCase());
  } catch {
    headFiles = null;
  }
  return headFiles;
}

/** Retourne un message de refus (string) ou null si le chemin est autorisé. */
export function checkPath(raw, projectDir) {
  const p = normalizePath(raw);
  const low = p.toLowerCase();
  const base = low.split('/').pop() ?? '';

  if (!ALLOWED_BASENAME.test(base) && SECRET_BASENAME.some((r) => r.test(base))) {
    return `Fichier sensible protégé (${base}) : il peut contenir de vrais secrets. Documentez les variables dans .env.example ; ne modifiez jamais un fichier de secrets.`;
  }

  const mig = /(?:^|\/)prisma\/migrations\/([^/]+)(?:\/|$)/.exec(low);
  if (mig) {
    const name = mig[1];
    if (name === 'migration_lock.toml') return 'prisma/migrations/migration_lock.toml est protégé (verrou du fournisseur de base).';
    const files = committedFiles(projectDir);
    if (files === null) return 'Impossible de vérifier (git indisponible) : modification de migration refusée par prudence.';
    if (files.some((f) => f.includes(`/prisma/migrations/${name}/`))) {
      return `La migration « ${name} » est déjà commitée : elle est immuable (sa somme de contrôle est vérifiée par Prisma). Créez une NOUVELLE migration à la place.`;
    }
  }

  const skill = /(?:^|\/)\.claude\/skills\/([^/]+)(?:\/|$)/.exec(low);
  if (skill) {
    const external = ['unslop', 'claude-automation-recommender'].includes(skill[1]) ||
      (projectDir && existsSync(posix.join(normalizePath(projectDir), '.claude/skills', skill[1], 'UPSTREAM.md')));
    if (external) return `« ${skill[1]} » est un skill externe copié à l'identique (licence/attribution) : ne pas le modifier. Mettre à jour = recopier depuis le dépôt d'origine (UPSTREAM.md).`;
  }
  return null;
}

// Verbes qui écrivent / suppriment / déplacent (heuristique volontairement large).
const WRITE_VERBS = /(^|[\s;&|(`])(sed|perl|ruby)\b[^;&|]*\s-[a-z]*i|(^|[\s;&|(`])(tee|cp|mv|rm|rmdir|truncate|dd|install|ln|chmod|chown|shred|unlink|touch|rsync|patch)\s|>|\bgit\s+(checkout|restore|rm|reset|clean|stash|apply|mv|am)\b|\b(writeFile|appendFile|write_text|write_bytes|createWriteStream|rename|unlink)\w*\b|\bopen\s*\([^)]*['"][wa]/;

/** Analyse une commande Bash : chaque « mot » qui ressemble à un chemin protégé, si la commande contient un verbe d'écriture. */
export function checkBash(command, projectDir) {
  if (!WRITE_VERBS.test(command)) return null;
  const tokens = command.split(/[\s;&|<>()=,'"`]+/).filter(Boolean);
  for (const t of tokens) {
    const r = checkPath(t, projectDir);
    if (r) return `${r} (commande Bash : ${t})`;
  }
  return null;
}

export function evaluate(input, projectDir) {
  const ti = input.tool_input ?? {};
  const paths = [];
  for (const k of ['file_path', 'notebook_path', 'path']) if (typeof ti[k] === 'string') paths.push(ti[k]);
  if (Array.isArray(ti.edits)) for (const e of ti.edits) if (e && typeof e.file_path === 'string') paths.push(e.file_path);
  for (const p of paths) {
    const r = checkPath(p, projectDir);
    if (r) return r;
  }
  if (typeof ti.command === 'string') return checkBash(ti.command, projectDir);
  return null;
}

async function main() {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    console.error('protect-files : entrée JSON illisible, action refusée par prudence.');
    process.exit(2);
  }
  const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const reason = evaluate(input, projectDir);
  if (reason) {
    console.error(`🛑 Protection ROB RUN : ${reason}`);
    process.exit(2);
  }
  process.exit(0);
}

import { fileURLToPath } from 'node:url';
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
