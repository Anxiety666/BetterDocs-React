#!/usr/bin/env node
// Phase 13.4.2 — reprises en planches 2×2 des icônes dont la planche 3×3 (Q1/Q2) était inutilisable (objets énormes et coupés, mortier rendu comme un livre,
// case vide). Ajoute les planches R1–R3 et le lot « lot-4-reprises » à premium-prompts-13-4-2.json, puis met le lot en file (aucun appel réseau).
// Usage : node premium-redo-13-4-2.mjs --max=<budget propre du lot>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadQueue, saveQueue, log } from './lib/store.mjs';
import { createBatch } from './lib/batch.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, 'premium-prompts-13-4-2.json');
const P = JSON.parse(fs.readFileSync(file, 'utf8'));
const max = Number((process.argv.find((a) => a.startsWith('--max=')) ?? '').split('=')[1]);
if (!(max > 0)) throw new Error('--max=<budget propre du lot en pollen> est obligatoire');

const BASE =
  'Photorealistic 3D rendered game icon, single object centred, dark blackened steel and worked metal with bronze, silver or gold accents, red and amber rim lighting, controlled studio lighting, deep relief and depth, tactical post-apocalyptic military style, no text, no letters, no logo, no watermark, uniform flat solid vivid magenta background (RGB 255, 0, 255), no gradient, no floor, no cast shadow on the background, readable at 32 px';
const POS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const MARGIN =
  'each object is shown COMPLETE and entirely inside its own cell, occupying about 60% of the cell, with a wide empty magenta margin on all four sides, nothing cropped, nothing touching a cell edge';
const R = [
  [
    'R1',
    [
      [
        'univers-academy',
        'a flat square steel mortarboard graduation cap seen from a three-quarter top view, bronze tassel hanging from the centre button, clearly a cap and not a book',
      ],
      ['defi-hebdo', 'a round steel calendar disc with seven radial segments, five lit amber, a bronze rim'],
      ['defi-saison', 'a heavy round steel medallion with a four-spoke season wheel in relief, bronze and red accents'],
      ['recompense-caisse', 'a closed small dark steel supply crate with bronze corner plates and a handle, whole crate visible'],
    ],
  ],
  [
    'R2',
    [
      ['recompense-coffre', 'a heavy iron strongbox with gold bands, lid slightly raised, warm amber light inside, whole box visible'],
      ['recompense-cle', 'an ornate brass key with a steel bow and a red stone, lying diagonally, whole key visible'],
      ['profil-cadre-vitrine', 'an empty rectangular display frame of dark steel and bronze with a hollow centre, thick bevelled border'],
      ['recompense-jeton', 'a thick round bronze token with an engraved star, shown slightly tilted so the edge is visible'],
    ],
  ],
  [
    'R3',
    [
      ['academie-diplome', 'a rolled diploma scroll tied with a red ribbon and a red wax seal, bronze tube ends'],
      ['academie-podium', 'a three-step steel podium with bronze top plates, front three-quarter view'],
      [
        'vide-hors-ligne',
        'a steel radio antenna mast with a snapped cable, mounted on a small round steel base plate, whole object visible',
      ],
      ['bot-embleme', 'a compact round steel badge showing a lit amber lantern silhouette in relief with a red rim, bronze ring'],
    ],
  ],
];
const ONLY = (process.argv.find((a) => a.startsWith('--lot=')) ?? '--lot=lot-4-reprises').split('=')[1];
if (ONLY === 'lot-5-reprises-bis') {
  R.length = 0;
  R.push([
    'R4',
    [
      ['bot-embleme', 'a round steel shield badge with a glowing amber lantern shape in relief at the centre, red rim, bronze ring'],
      ['vide-hors-ligne', 'an unplugged steel power plug with bronze prongs and a short cut cable lying coiled beside it'],
      ['recompense-caisse', 'a closed rectangular dark steel supply crate with a hinged lid, two side handles and bronze corner caps'],
      ['vide-recherche', 'a pair of steel field binoculars with bronze rings, seen from the front three-quarter view'],
    ],
  ]);
}
const planches = R.map(([id, cells]) => ({
  id,
  grille: 2,
  megapixels: 4,
  coutMesure: 0.05625,
  icones: cells.map((c) => c[0]),
  prompt: `${BASE}. A 2x2 grid of 4 separate icons on one image, each icon alone in its own equal cell, no overlap, no frame, no grid lines, same lighting and same scale in every cell; ${MARGIN}. ${cells.map((c, i) => `${POS[i]}: ${c[1]}`).join('; ')}`,
}));
P.planches = [...P.planches.filter((s) => !planches.some((n) => n.id === s.id)), ...planches];
const lot = {
  id: ONLY,
  objet:
    ONLY === 'lot-4-reprises'
      ? 'Reprises en 2×2 des icônes inutilisables de Q1/Q2 (3×3 rendu trop grand, mortier = livre, case vide).'
      : 'Dernière reprise (R3 : deux cases ignorées par le modèle) : emblème du bot, hors ligne, caisse, recherche.',
  planches: planches.map((s) => s.id),
  singles: [],
};
P.lots = [...P.lots.filter((l) => l.id !== lot.id), lot];
fs.writeFileSync(file, JSON.stringify(P, null, 2) + '\n');

const q = loadQueue();
if (Object.values(q.batches ?? {}).some((b) => b.label === `premium 13.4.2 ${lot.id}`)) throw new Error('lot déjà créé');
const num = () => Math.max(0, ...q.jobs.map((j) => Number(j.id.slice(1)) || 0)) + 1;
const ids = [];
planches.forEach((s, i) => {
  const job = {
    id: `j${String(num()).padStart(3, '0')}`,
    scene: `premium-${s.id}`,
    provider: 'pollinations',
    model: 'black-forest-labs/flux.2-pro',
    seed: 8500 + (ONLY === 'lot-4-reprises' ? 0 : 10) + i,
    width: 2000,
    height: 2000,
    prompt: s.prompt,
    kind: 'icon-sheet',
    status: 'pending',
    attempts: 0,
    nextAt: 0,
    createdAt: new Date().toISOString(),
  };
  q.jobs.push(job);
  ids.push(job.id);
});
const b = createBatch(q, { label: `premium 13.4.2 ${lot.id}`, maxSpendPollen: max, jobIds: ids });
log({ event: 'batch_created', batch: b.id, label: b.label, max: b.maxSpendPollen, jobs: b.jobIds });
saveQueue(q);
console.log(`Lot ${b.id} : ${ids.join(', ')}, budget propre ${b.maxSpendPollen}. Rien n'est lancé.`);
