/**
 * `npm run assets:final` — PROCÉDURE UNIQUE d'intégration des images du catalogue (phase 13.4.1). Elle n'ajoute aucune infrastructure : elle enchaîne les outils
 * existants (`assets:import`, validation par lot du cœur, `assets:publier`) et mesure la couverture AUTHENTIQUE.
 *
 *   --archive=<fichier.zip> | --dir=<dossier>     images nommées par identifiant (slug ou clé d'icône, ex. `rc556_m1.png`), jamais par nom d'affichage
 *   (sans autre option)                           APERÇU : aucune écriture ; planche HTML + plan.json dans tools/reports/assets-import
 *   --appliquer                                   propose toutes les images (lot atomique annulable, stockage privé) ; rien n'est affiché
 *   --valider --licence="<texte>" --autorisation-ecrite
 *                                                 valide ensuite le lot et publie. Exige un texte de licence décrivant l'autorisation ÉCRITE (≥ 30 caractères)
 *                                                 ET le drapeau explicite : sans eux, rien n'est jamais validé ni publié.
 *   --fichier=items.json                          catalogue hors ligne pour l'aperçu seulement
 * Après publication, toutes les interfaces (encyclopédie, STRATEGY, COMMAND CENTER, ACADEMY, LIVE, Discord) utilisent les images via le catalogue central,
 * sans modification de code. Annulation d'un lot : `npm run assets:import -- --annuler=<lot>`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createPrisma } from '@robrun/db';
import { assetStats, stagingRoot, validateBatch, type BatchManifest } from '@robrun/core';

const arg = (n: string): string | undefined => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3);
const flag = (n: string): boolean => process.argv.includes(`--${n}`);
const out = (s: string): void => void process.stdout.write(s + '\n');
const tsx = path.resolve('node_modules/tsx/dist/cli.mjs');

function run(script: string, args: string[]): { code: number; stdout: string } {
  const r = spawnSync(process.execPath, [tsx, script, ...args], { encoding: 'utf8', env: process.env });
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  return { code: r.status ?? 1, stdout: r.stdout };
}

async function main(): Promise<void> {
  const source = arg('archive') ? [`--archive=${arg('archive')}`] : arg('dir') ? [`--dir=${arg('dir')}`] : null;
  if (!source) {
    process.stderr.write(
      'Usage : --archive=<zip> | --dir=<dossier> [--appliquer [--valider --licence="…" --autorisation-ecrite]] [--fichier=items.json]\n',
    );
    process.exit(1);
  }
  const extra = [...(arg('fichier') ? [`--fichier=${arg('fichier')}`] : []), ...(flag('remplacer') ? ['--remplacer'] : [])];
  if (!flag('appliquer')) {
    out('— Étape 1/1 : aperçu (aucune écriture) —');
    process.exit(run('scripts/assets-import.ts', [...source, '--apercu', ...extra]).code);
  }
  const wantValidate = flag('valider');
  const licence = (arg('licence') ?? '').trim();
  if (wantValidate && (licence.length < 30 || !flag('autorisation-ecrite'))) {
    process.stderr.write(
      'Validation refusée : fournissez --licence="<texte décrivant l’autorisation écrite, ≥ 30 caractères>" ET --autorisation-ecrite. Aucune image n’a été touchée.\n',
    );
    process.exit(3);
  }
  out('— Étape 1 : aperçu —');
  const preview = run('scripts/assets-import.ts', [...source, '--apercu', ...extra]);
  if (preview.code !== 0) process.exit(preview.code);
  out('— Étape 2 : proposition atomique du lot —');
  const applied = run('scripts/assets-import.ts', [...source, '--appliquer', ...extra]);
  if (applied.code !== 0) process.exit(applied.code);
  const batchId = /Lot (lot-[0-9]{8}T[0-9]{6}Z-[a-f0-9]{6}) :/.exec(applied.stdout)?.[1];
  const url = process.env.DATABASE_URL;
  if (!url) process.exit(1);
  const prisma = createPrisma(url, { silent: true });
  try {
    if (batchId && wantValidate) {
      const manifest = JSON.parse(readFileSync(path.join(stagingRoot(), 'lots', batchId, 'manifest.json'), 'utf8')) as BatchManifest;
      out(`— Étape 3 : validation de ${manifest.entries.length} image(s) (licence décrite) —`);
      const slugs = manifest.entries.map((e) => e.slug);
      let done = 0;
      const failed: { slug: string; code: string }[] = [];
      for (let i = 0; i < slugs.length; i += 200) {
        const r = await validateBatch(prisma, slugs.slice(i, i + 200), {
          license: licence,
          actor: { discordId: 'import-par-lot', name: 'assets:final' },
        });
        done += r.done.length;
        failed.push(...r.failed);
      }
      out(
        `Validées : ${done} · refusées : ${failed.length}${
          failed.length
            ? ` (${failed
                .slice(0, 5)
                .map((f) => `${f.slug}:${f.code}`)
                .join(', ')})`
            : ''
        }`,
      );
      out('— Étape 4 : publication —');
      const pub = run('scripts/assets-publier.ts', []);
      if (pub.code !== 0) process.exit(pub.code);
    } else if (batchId) {
      out(
        'Le lot est PROPOSÉ, rien n’est affiché. Validation : relancez avec --valider --licence="…" --autorisation-ecrite, ou utilisez /admin/ressources.',
      );
    }
    const s = await assetStats(prisma);
    out(
      `Couverture authentique : ${s.illustrated}/${s.total} objets illustrés (validés et affichables) · en attente : ${s.awaitingAuthorisation} · silhouettes de repli pour le reste.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main();
