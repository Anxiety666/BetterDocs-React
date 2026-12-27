#!/usr/bin/env node
// Lot « site » 13.7 : une génération à la fois via `cli.mjs quest-one` (étape site-13-7, solde payant surveillé, jamais de recharge).
// Usage : node site-13-7-run.mjs --jobs=site-13-7-jobs.json --out=<dossier> --seed=41 [--only=a,b] [--model=...] [--tag=cmp] [--stage-max=0.5] [--dry]
// Le fichier de tâches porte, par tâche : id, format (icone|carte|scene), sujet, et éventuellement model, w, h.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d = '') => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const spec = JSON.parse(fs.readFileSync(path.resolve(HERE, arg('jobs', 'site-13-7-jobs.json')), 'utf8'));
const OUT = path.resolve(HERE, arg('out', '../../assets/illustrations/imagegen/graphics-13-7-5'));
const seed = Number(arg('seed', '41'));
const only = arg('only') ? arg('only').split(',') : null;
const forced = arg('model');
const tag = arg('tag');
const stage = arg('stage', 'graphics-13-7-5');
const stageMax = arg('stage-max', '0.35');
const dry = process.argv.includes('--dry');

const COMMON =
  'no text, no letters, no numbers, no logo, no watermark, tactical post-apocalyptic military style, one single subject fully inside the frame with generous margin';
const ICON = `Photorealistic 3D rendered game asset, worked metal, leather and enamel with real material detail, deep relief and depth, controlled studio lighting with warm amber key light and a coloured rim light, sharp readable silhouette at small size, ${COMMON}, uniform flat solid vivid chroma green background (RGB 0, 255, 0), no gradient, no floor, no cast shadow on the background`;
const SCENE = `Cinematic photographic scene, fortified industrial-military complex mood, worn steel, concrete, patinated wood and brass, one warm amber lamp and one second coloured light, deep blacks slightly lifted, shallow depth of field, ${COMMON}, wide composition with calm dark space on one side`;

fs.mkdirSync(OUT, { recursive: true });
let n = 0;
for (const j of spec.jobs) {
  if (only && !only.includes(j.id)) continue;
  const model = forced || j.model || spec.model;
  const [w, h] = j.w && j.h ? [j.w, j.h] : j.format === 'icone' ? [1024, 1024] : j.format === 'carte' ? [1280, 864] : [1280, 864];
  const short = model.split('/').pop();
  const name = `${j.id}${tag ? `-${short}` : ''}-s${seed}`;
  const out = path.join(OUT, `${name}.png`);
  if (fs.existsSync(out)) continue;
  const pf = path.join(OUT, `${name}.prompt.txt`);
  fs.writeFileSync(pf, `${j.format === 'icone' ? ICON : SCENE}. Subject: ${j.sujet}`);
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
    `--label=${name}`,
  ];
  if (dry) args.push('--dry');
  const r = spawnSync('node', args, { stdio: 'inherit' });
  n++;
  if (r.status !== 0) {
    console.error(`Arrêt : ${name} (code ${r.status}).`);
    process.exit(r.status ?? 1);
  }
}
console.log(`${n} génération(s) traitée(s).`);
