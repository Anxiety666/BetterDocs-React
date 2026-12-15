#!/usr/bin/env node
// Assemble le dossier de livraison artistique (ZIP) : originaux (retenus et écartés), versions optimisées, captures d'intégration,
// comparatifs avant/après, prompts, comparatif des modèles, bilan financier, direction artistique, plan.
//   node imagegen/pack.mjs [--out=../docs/EL-ZOBIUM-ILLUSTRATIONS-DEMONSTRATION.zip]
// Prérequis : captures dans reports/imagegen (après) et reports/imagegen-avant (avant), produites par imagegen/verify.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import sharp from 'sharp';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.resolve(arg('out', path.join(ROOT, 'docs/EL-ZOBIUM-ILLUSTRATIONS-DEMONSTRATION.zip')));
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'zobium-pack-'));
const top = path.join(stage, 'EL-ZOBIUM-ILLUSTRATIONS-DEMONSTRATION');
const cp = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(top, to)), { recursive: true });
  fs.copyFileSync(from, path.join(top, to));
};
const copyDir = (from, to, filter = () => true) => {
  for (const f of fs.readdirSync(from)) if (filter(f) && fs.statSync(path.join(from, f)).isFile()) cp(path.join(from, f), path.join(to, f));
};

// 1. Originaux (tous, y compris écartés) + provenance JSON
copyDir(path.join(ROOT, 'assets/illustrations/originaux'), 'originaux', (f) => /\.(jpg|png|webp)$/.test(f));
copyDir(path.join(ROOT, 'assets/illustrations/originaux/alternatives'), 'originaux/alternatives');
copyDir(path.join(ROOT, 'assets/illustrations/imagegen'), 'donnees-brutes', (f) => /\.(json|jsonl)$/.test(f));
// 2. Optimisées
copyDir(path.join(ROOT, 'apps/web/public/scenes'), 'optimisees', (f) => f.endsWith('.webp'));
// 3. Captures après / avant
const AFTER = path.join(ROOT, 'tools/reports/imagegen');
const BEFORE = path.join(ROOT, 'tools/reports/imagegen-avant');
copyDir(AFTER, 'integration', (f) => f.endsWith('.png'));
copyDir(BEFORE, 'avant', (f) => f.endsWith('.png'));
// 4. Comparatifs avant | après côte à côte
const LABEL = 56;
const DEV = { pc: 'ordinateur 1440 px', se: 'iPhone SE 375 px', p7: 'Pixel 7 412 px' };
const SCREEN = { login: 'Connexion', home: 'Quartier général', strategy: 'ZOBIUM STRATEGY' };
for (const scene of Object.keys(SCREEN))
  for (const dev of Object.keys(DEV)) {
    const a = path.join(BEFORE, `${scene}-${dev}.png`);
    const b = path.join(AFTER, `${scene}-${dev}.png`);
    if (!fs.existsSync(a) || !fs.existsSync(b)) continue;
    const [ma, mb] = await Promise.all([sharp(a).metadata(), sharp(b).metadata()]);
    const gap = 16;
    const w = ma.width + gap + mb.width;
    const h = Math.max(ma.height, mb.height) + LABEL;
    const svg = (txt, x) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${LABEL}"><text x="${x}" y="38" font-family="sans-serif" font-size="26" fill="#e8e8ea">${txt}</text></svg>`;
    const buf = await sharp({ create: { width: w, height: h, channels: 3, background: '#0b0b0d' } })
      .composite([
        { input: Buffer.from(svg(`AVANT — ${SCREEN[scene]} (${DEV[dev]})`, 12)), top: 0, left: 0 },
        { input: Buffer.from(svg(`APRÈS — illustration générée`, ma.width + gap + 12)), top: 0, left: 0 },
        { input: a, top: LABEL, left: 0 },
        { input: b, top: LABEL, left: ma.width + gap },
      ])
      .png()
      .toBuffer();
    fs.mkdirSync(path.join(top, 'comparatifs-avant-apres'), { recursive: true });
    fs.writeFileSync(path.join(top, 'comparatifs-avant-apres', `${scene}-${dev}-avant-apres.png`), buf);
  }
// 5. Prompts de chaque génération (depuis la file persistante)
const q = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/illustrations/imagegen/queue.json'), 'utf8'));
const md = [
  '# Prompts, graines et coûts de chaque génération',
  '',
  'Source : file persistante de l’outil (`queue.json`). Le style commun est répété dans chaque prompt.',
  '',
];
for (const j of q.jobs) {
  md.push(`## ${j.id} — ${j.scene} — ${j.model}`, '');
  md.push(`- Statut : **${j.status}**${j.error ? ` (${String(j.error).replace(/\s+/g, ' ').slice(0, 160)})` : ''}`);
  md.push(
    `- Graine : ${j.seed} — taille demandée : ${j.width}×${j.height}${j.quality ? ` — obtenue : ${j.quality.width}×${j.quality.height}, ${(j.quality.bytes / 1024).toFixed(0)} Ko` : ''}`,
  );
  if (j.cost?.paidSpent != null) md.push(`- Coût mesuré : ${j.cost.paidSpent} pollen`);
  if (j.file) md.push(`- Fichier : \`${j.file.replace('assets/illustrations/', '')}\``);
  md.push('', '```text', j.prompt, '```', '');
}
fs.writeFileSync(path.join(top, '02-PROMPTS.md'), md.join('\n'));
// 6. Documents
const D = path.join(ROOT, 'docs/dossier-illustrations');
for (const f of fs.readdirSync(D)) cp(path.join(D, f), f);
cp(path.join(ROOT, 'docs/DIRECTION-ARTISTIQUE-UNIVERS.md'), '04-DIRECTION-ARTISTIQUE-UNIVERS.md');
cp(path.join(ROOT, 'tools/imagegen/universes.json'), 'universes.json');
cp(path.join(ROOT, 'assets/illustrations/PROVENANCE.md'), 'PROVENANCE.md');
// Garde-fou : aucun secret dans le dossier
const bad = spawnSync('grep', [
  '-rIlEi',
  'authorization:|bearer [a-z0-9]{20,}|sk_[a-z0-9]{16,}|api[_-]?key["\']?\\s*[:=]\\s*["\'][^"\']{12,}',
  top,
]);
if (bad.stdout.length) throw new Error(`Secret possible détecté : ${bad.stdout.toString()}`);
fs.rmSync(OUT, { force: true });
const z = spawnSync('zip', ['-qr', OUT, path.basename(top)], { cwd: stage });
if (z.status !== 0) throw new Error(`zip a échoué : ${z.stderr}`);
fs.rmSync(stage, { recursive: true, force: true });
console.log(`Livré : ${OUT} (${(fs.statSync(OUT).size / 1024 / 1024).toFixed(1)} Mo)`);
