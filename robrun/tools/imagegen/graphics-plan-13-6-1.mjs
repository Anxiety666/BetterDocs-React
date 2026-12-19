#!/usr/bin/env node
// Estimation de coût de la direction artistique 13.6.1. LECTURE SEULE : aucun appel réseau, aucune génération, aucune dépense.
// Usage : node tools/imagegen/graphics-plan-13-6-1.mjs [--solde-paye=0.3325] [--depense=1.6675] [--plafond=1.9]
// Les valeurs par défaut sont celles relevées par `node tools/imagegen/cli.mjs balance|spend` (lecture seule) le 2026-12-19.
import fs from 'node:fs';
const arg = (n, d) => Number((process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=')[1]);
const paid = arg('solde-paye', 0.3325);
const spent = arg('depense', 1.6675);
const cap = arg('plafond', 1.9);
const cat = JSON.parse(fs.readFileSync(new URL('../../docs/ressources/direction-artistique-13-6-1.json', import.meta.url), 'utf8'));
const unit = cat.coutPlancheMesure;
const lots = {};
for (const i of cat.icones) (lots[i.lot] ??= []).push(i);
let cumul = 0;
console.log(
  `Planche 2×2 à 4 MP (${cat.modele}) : ${unit} pollen mesuré · solde payant ${paid} · dépense cumulée ${spent}/${cap} (reste sous le plafond : ${(cap - spent).toFixed(4)})`,
);
for (const [lot, items] of Object.entries(lots)) {
  const sheets = Math.ceil(items.length / 4);
  const base = sheets * unit;
  const withRetakes = Math.ceil(sheets * 1.34) * unit; // une reprise de planche pour trois (marge observée en 13.4.2)
  cumul += withRetakes;
  console.log(
    `Lot ${lot} : ${items.length} icônes · ${sheets} planches = ${base.toFixed(5)} · avec reprises ≈ ${withRetakes.toFixed(5)} · cumul ${cumul.toFixed(5)} ` +
      `${cumul <= paid ? '(couvert par le solde payant)' : '(AU-DELÀ du solde payant : recharge nécessaire)'} ${spent + cumul <= cap ? '' : '(AU-DELÀ du plafond autorisé : nouvelle autorisation)'}`,
  );
}
console.log(
  `Total ${cat.icones.length} icônes · coût de base ${(Object.values(lots).reduce((n, l) => n + Math.ceil(l.length / 4), 0) * unit).toFixed(5)} pollen.`,
);
