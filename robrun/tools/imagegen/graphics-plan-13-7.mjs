#!/usr/bin/env node
// Estimateur en LECTURE SEULE du catalogue 13.7 : aucun appel réseau, aucune génération, aucune dépense.
// Usage : node graphics-plan-13-7.mjs [--md=chemin.md]
import { readFileSync, writeFileSync } from 'node:fs';
const cat = JSON.parse(readFileSync(new URL('./catalogue-13-7.json', import.meta.url), 'utf8'));
// Tarifs Quest lus par `cli.mjs quest-plan` le 23/12/2026 (pollen par mégapixel).
const RATE = { 'z-image-turbo': 0.004, 'flux.2-klein-4b': 0.005, 'flux.1.1-pro': 0.03, 'flux.2-flex': 0.0375 };
const ATTEMPTS = 2.5; // meilleur-de-N + reprises (mesuré : 13.6.1 ≈ 0,0054 par ressource à 1 MP avec reprises)
const fmt = (n) => n.toFixed(3).replace('.', ',');
const rows = cat.groupes.map((g) => {
  const mp = cat.formats[g.format].mp;
  const n = g.items.length;
  const cost = Object.fromEntries(Object.entries(RATE).map(([m, r]) => [m, n * mp * r * ATTEMPTS]));
  return { id: g.id, nom: g.nom, format: g.format, n, mp, cost, lieu: g.lieu };
});
const total = (m) => rows.reduce((s, r) => s + r.cost[m], 0);
const N = rows.reduce((s, r) => s + r.n, 0);
const cmpMp = 1.57;
const cmpCost =
  cat.comparaison.sujets.length *
  cmpMp *
  (RATE['z-image-turbo'] + RATE['flux.2-klein-4b'] + RATE['flux.1.1-pro'] + RATE['flux.2-flex']) *
  2;
let md = `# Catalogue chiffré 13.7 (généré par \`graphics-plan-13-7.mjs\`, lecture seule)\n\n`;
md += `**${N} créations originales** en ${rows.length} groupes. Coûts en pollen Quest, ×${ATTEMPTS} pour le meilleur-de-N et les reprises. Rien n'est lancé.\n\n`;
md += `| Groupe | Format | Nb | Z-Image Turbo | FLUX.2 Klein | FLUX.1.1 Pro | FLUX.2 Flex |\n|---|---|---|---|---|---|---|\n`;
for (const r of rows)
  md += `| ${r.nom} | ${r.format} | ${r.n} | ${fmt(r.cost['z-image-turbo'])} | ${fmt(r.cost['flux.2-klein-4b'])} | ${fmt(r.cost['flux.1.1-pro'])} | ${fmt(r.cost['flux.2-flex'])} |\n`;
md += `| **Total** | | **${N}** | **${fmt(total('z-image-turbo'))}** | **${fmt(total('flux.2-klein-4b'))}** | **${fmt(total('flux.1.1-pro'))}** | **${fmt(total('flux.2-flex'))}** |\n\n`;
md += `Comparaison de qualité préalable (${cat.comparaison.sujets.length} sujets × 4 modèles × 2 essais) : **${fmt(cmpCost)}**.\n`;
const out = process.argv.find((a) => a.startsWith('--md='));
if (out) writeFileSync(out.slice(5), md);
process.stdout.write(md);
