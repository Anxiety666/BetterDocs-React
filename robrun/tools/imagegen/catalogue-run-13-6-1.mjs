#!/usr/bin/env node
// Lance les générations du catalogue complémentaire 13.6.1, UNE PAR UNE, via `cli.mjs quest-one` (étape « catalogue-13-6-1 »).
// Tous les garde-fous (clé Quest seule vérifiée en direct, plafond d'étape 0,38, solde payant surveillé) sont ceux de quest-one.
// Usage : node catalogue-run-13-6-1.mjs --seed=7 [--only=SB1,TR1] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../assets/illustrations/imagegen/catalogue-13-6-1');
const spec = JSON.parse(fs.readFileSync(path.join(HERE, 'catalogue-13-6-1.json'), 'utf8'));
const arg = (n, d = '') => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const seedOnly = arg('seed');
const only = arg('only') ? arg('only').split(',') : null;
const dry = process.argv.includes('--dry');

fs.mkdirSync(OUT, { recursive: true });
const prompt = (j) =>
  [spec.styles[j.style], j.grille ? spec.styles.grille : '', j.sujet]
    .filter(Boolean)
    .join(j.style === 'scene' ? '. Subject: ' : '. ')
    .replace(/\s+/g, ' ');

let n = 0;
for (const j of spec.jobs) {
  if (only && !only.includes(j.id)) continue;
  for (const seed of j.seeds) {
    if (seedOnly && Number(seedOnly) !== seed) continue;
    const out = path.join(OUT, `${j.id}-s${seed}.png`);
    if (fs.existsSync(out)) continue;
    const pf = path.join(OUT, `${j.id}.prompt.txt`);
    fs.writeFileSync(pf, prompt(j));
    const args = [
      path.join(HERE, 'cli.mjs'),
      'quest-one',
      `--model=${spec.modele}`,
      `--prompt-file=${pf}`,
      `--out=${out}`,
      `--width=${j.w}`,
      `--height=${j.h}`,
      `--seed=${seed}`,
      '--stage=catalogue-13-6-1',
      `--label=${j.id}`,
    ];
    if (dry) args.push('--dry');
    const r = spawnSync('node', args, { stdio: 'inherit' });
    n++;
    if (r.status !== 0) {
      console.error(`Arrêt : ${j.id} seed ${seed} a échoué (code ${r.status}).`);
      process.exit(r.status ?? 1);
    }
  }
}
console.log(`${n} génération(s) traitée(s).`);
