#!/usr/bin/env node
// Production 13.7 : une génération à la fois via `cli.mjs quest-one` (étape prod-13-7, plafond 1,75 Quest, solde payant surveillé).
// Usage : node catalogue-run-13-7.mjs --seed=31 [--only=a,b] [--stage=prod-13-7] [--stage-max=1.75] [--model=...] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../assets/illustrations/imagegen/catalogue-13-7');
const spec = JSON.parse(fs.readFileSync(path.join(HERE, 'catalogue-jobs-13-7.json'), 'utf8'));
const arg = (n, d = '') => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const seed = Number(arg('seed', '31'));
const only = arg('only') ? arg('only').split(',') : null;
const stage = arg('stage', 'prod-13-7');
const stageMax = arg('stage-max', '1.75');
const forced = arg('model');
const dry = process.argv.includes('--dry');
const ICON =
  'Photorealistic 3D rendered game asset, dark blackened steel and worked metal with bronze, silver or gold accents, red and amber rim lighting, controlled studio lighting, deep relief and depth, tactical post-apocalyptic military style, no text, no letters, no numbers, no logo, no watermark, uniform flat solid vivid magenta background (RGB 255, 0, 255), no gradient, no floor, no cast shadow on the background, one single object fully inside the frame with generous margin';
const SCENE =
  'Cinematic photographic scene, fortified industrial-military complex mood, worn steel, concrete, patinated wood and brass, one warm amber lamp, one second coloured light, deep blacks slightly lifted, calm darker space on the left third, no person, absolutely no text, no letters, no sign, no logo, no watermark, filmic grain';
fs.mkdirSync(OUT, { recursive: true });
let n = 0;
for (const j of spec.jobs) {
  if (only && !only.includes(j.id)) continue;
  const seal = j.id.endsWith('-sceau');
  const iconic = j.format === 'icone' || seal;
  const model = forced || (iconic ? spec.modele : spec.modeleScene);
  const [w, h] = iconic ? [992, 992] : j.format === 'scene' ? [1280, 1280] : [1472, 992];
  const out = path.join(OUT, `${j.id}-s${seed}.png`);
  if (fs.existsSync(out)) continue;
  const pf = path.join(OUT, `${j.id}.prompt.txt`);
  fs.writeFileSync(pf, `${iconic ? ICON : SCENE}. Subject: ${j.sujet}`);
  const args = [
    path.join(HERE, 'cli.mjs'),
    'quest-one',
    `--model=${model}`,
    `--prompt-file=${pf}`,
    `--out=${out}`,
    `--width=${w}`,
    `--height=${h}`,
    `--seed=${seed}`,
    `--stage=${stage}`,
    `--stage-max=${stageMax}`,
    `--label=${j.id}`,
  ];
  if (dry) args.push('--dry');
  const r = spawnSync('node', args, { stdio: 'inherit' });
  n++;
  if (r.status !== 0) {
    console.error(`Arrêt : ${j.id} (code ${r.status}).`);
    process.exit(r.status ?? 1);
  }
}
console.log(`${n} génération(s) traitée(s).`);
