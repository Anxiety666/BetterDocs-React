#!/usr/bin/env node
// Phase 13.4.2 — met en file les tâches d'un lot de génération des icônes premium (AUCUN appel réseau, aucune dépense).
// Usage : node premium-queue-13-4-2.mjs --lot=<lot-0-essai|lot-1-priorite-1|lot-2-heros|lot-3-secondaire> --max=<pollen>
// Le lancement réel reste « cli.mjs run --batch=<id> --paid-budget ».
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadQueue, saveQueue, log } from './lib/store.mjs';
import { createBatch } from './lib/batch.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const P = JSON.parse(fs.readFileSync(path.join(here, 'premium-prompts-13-4-2.json'), 'utf8'));
const arg = (n, d = '') => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const lot = P.lots.find((l) => l.id === arg('lot'));
if (!lot) throw new Error(`lot inconnu : ${arg('lot')} (connus : ${P.lots.map((l) => l.id).join(', ')})`);
const max = Number(arg('max'));
if (!(max > 0)) throw new Error('--max=<budget propre du lot en pollen> est obligatoire');

const q = loadQueue();
if (Object.values(q.batches ?? {}).some((b) => b.label === `premium 13.4.2 ${lot.id}`)) throw new Error('lot déjà créé');
const num = () => Math.max(0, ...q.jobs.map((j) => Number(j.id.slice(1)) || 0)) + 1;
const seedBase = 8000 + P.lots.indexOf(lot) * 100;
const ids = [];
const add = (scene, prompt, w, h, seed) => {
  const job = {
    id: `j${String(num()).padStart(3, '0')}`,
    scene,
    provider: 'pollinations',
    model: 'black-forest-labs/flux.2-pro',
    seed,
    width: w,
    height: h,
    prompt,
    kind: 'icon-sheet',
    status: 'pending',
    attempts: 0,
    nextAt: 0,
    createdAt: new Date().toISOString(),
  };
  q.jobs.push(job);
  ids.push(job.id);
};
lot.planches.forEach((id, i) => {
  const s = P.planches.find((x) => x.id === id);
  add(`premium-${id}`, s.prompt, 2000, 2000, seedBase + i);
});
lot.singles.forEach((id, i) => {
  const s = P.heros.find((x) => x.id === id);
  add(`premium-${id}`, s.prompt, 1408, 1408, seedBase + 50 + i);
});
const b = createBatch(q, { label: `premium 13.4.2 ${lot.id}`, maxSpendPollen: max, jobIds: ids });
log({ event: 'batch_created', batch: b.id, label: b.label, max: b.maxSpendPollen, jobs: b.jobIds });
saveQueue(q);
console.log(`Lot ${b.id} « ${b.label} » : ${ids.length} tâche(s) ${ids.join(', ')}, budget propre ${b.maxSpendPollen}. Rien n'est lancé.`);
