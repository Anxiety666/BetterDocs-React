/**
 * Contrôle de compatibilité d'un RETOUR EN ARRIÈRE (lecture seule, ne modifie rien).
 *
 *   npm run maj:verifier-retour -- <commit ou étiquette cible>
 *
 * Compare les migrations du code actuel à celles de la version cible : celles que la cible ne connaît pas (déjà appliquées à la base)
 * sont lues et classées (`classifyMigrationSql`). Code de sortie : 0 = compatible, 2 = compatible avec réserves (avertissements),
 * 3 = incompatible (le schéma contient des changements que l'ancien code ne supporte pas : NE PAS revenir en arrière avec ce code,
 * restaurer plutôt une sauvegarde vers une base vide — voir docs/SAUVEGARDES-ET-RESTAURATION.md).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { classifyMigrationSql } from './lib/maj-outils';

const racine = resolve(__dirname, '..');
const dossier = 'packages/db/prisma/migrations';
const cible = process.argv[2];
if (!cible || !/^[\w./^~-]{1,100}$/.test(cible)) {
  process.stderr.write('Indiquez la version cible (commit ou étiquette).\n');
  process.exit(1);
}

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: racine, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

let anciennes: Set<string>;
try {
  anciennes = new Set(
    git(['ls-tree', '--name-only', cible, '--', `${dossier}/`])
      .split('\n')
      .map((l) => l.trim().split('/').pop() ?? '')
      .filter((l) => /^\d{14}_/.test(l)),
  );
} catch {
  process.stderr.write(`Version « ${cible} » introuvable ou illisible.\n`);
  process.exit(1);
}

const actuelles = readdirSync(join(racine, dossier))
  .filter((n) => /^\d{14}_/.test(n))
  .sort();
const inconnues = actuelles.filter((n) => !anciennes.has(n));
let bloquant = false;
let reserves = false;
if (inconnues.length === 0) {
  process.stdout.write('Aucune migration à ignorer : le schéma est celui de la version cible.\n');
  process.exit(0);
}
process.stdout.write(`${inconnues.length} migration(s) appliquée(s) que la version cible ne connaît pas :\n`);
for (const n of inconnues) {
  const f = join(racine, dossier, n, 'migration.sql');
  const v = existsSync(f) ? classifyMigrationSql(readFileSync(f, 'utf8')) : { blocking: ['fichier illisible'], warnings: [] };
  const etat = v.blocking.length > 0 ? 'INCOMPATIBLE' : v.warnings.length > 0 ? 'réserve' : 'additive';
  if (etat !== 'additive')
    process.stdout.write(
      `  - ${n} : ${etat}${[...v.blocking, ...v.warnings].length > 0 ? ` (${[...v.blocking, ...v.warnings].join(' ; ')})` : ''}\n`,
    );
  if (v.blocking.length > 0) bloquant = true;
  else if (v.warnings.length > 0) reserves = true;
}
if (bloquant) {
  process.stdout.write(
    '\nRésultat : INCOMPATIBLE. Remettre l’ancien code ne suffit pas : le schéma a changé de façon que l’ancien code ne supporte pas.\n',
  );
  process.exit(3);
}
process.stdout.write(
  reserves
    ? '\nRésultat : compatible avec réserves (l’ancien code ignore ou refuse proprement les nouveautés ; certaines fonctions seront inactives).\n'
    : '\nRésultat : compatible (migrations additives : l’ancien code les ignore).\n',
);
process.exit(reserves ? 2 : 0);
