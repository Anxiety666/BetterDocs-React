#!/usr/bin/env node
// Hook PostToolUse (Edit | Write | MultiEdit) : formate le fichier modifié avec le Prettier INSTALLÉ dans robrun/ (aucun téléchargement).
// Ne bloque jamais (toujours exit 0) : un échec de formatage s'affiche seulement. Périmètre = robrun/ (config + .prettierignore du projet).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|json|css|scss|yml|yaml|html)$/i;
const EXCLUDE = [
  /(^|\/)node_modules\//, /(^|\/)\.next\//, /(^|\/)coverage\//, /(^|\/)prisma\/migrations\//, /(^|\/)\.claude\/skills\//,
  /\.tsbuildinfo$/, /(^|\/)next-env\.d\.ts$/, /(^|\/)package-lock\.json$/, /(^|\/)\.vitest\//,
  /(^|\/)\.env(\..*)?$/i, /\.(pem|key|p12|pfx|jks)$/i, /(^|\/)credentials.*\.json$/i, /(^|\/)secrets?\.(json|ya?ml|toml|env|txt|ini)$/i,
];

/** Retourne le chemin relatif à robrun/ si le fichier doit être formaté, sinon null. */
export function formatTarget(raw, projectDir) {
  const norm = (s) => posix.normalize(String(s).replace(/\\/g, '/').replace(/\/+/g, '/'));
  const p = norm(raw), root = norm(projectDir).replace(/\/$/, '');
  if (!p.toLowerCase().startsWith(`${root.toLowerCase()}/robrun/`)) return null;
  const rel = p.slice(root.length + 1);
  const inRob = rel.slice('robrun/'.length);
  if (!EXT.test(inRob) || EXCLUDE.some((r) => r.test(rel))) return null;
  return inRob;
}

async function main() {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  try {
    const input = JSON.parse(raw);
    const ti = input.tool_input ?? {};
    const files = [];
    if (typeof ti.file_path === 'string') files.push(ti.file_path);
    if (Array.isArray(ti.edits)) for (const e of ti.edits) if (e && typeof e.file_path === 'string') files.push(e.file_path);
    const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    const bin = posix.join(projectDir.replace(/\\/g, '/'), 'robrun/node_modules/prettier/bin/prettier.cjs');
    if (!existsSync(bin)) return; // pas de téléchargement : Prettier local absent => on ne fait rien
    for (const f of new Set(files)) {
      const t = formatTarget(f, projectDir);
      if (!t) continue;
      execFileSync(process.execPath, [bin, '--write', '--ignore-path', '.prettierignore', '--log-level', 'warn', t], {
        cwd: posix.join(projectDir.replace(/\\/g, '/'), 'robrun'), stdio: ['ignore', 'ignore', 'inherit'],
      });
    }
  } catch (e) {
    console.error(`format-prettier : ignoré (${e instanceof Error ? e.message.split('\n')[0] : 'erreur'})`);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
process.exitCode = 0;
