// Estimation de coût de la future phase « icônes premium ». LECTURE SEULE : ne génère rien, n'appelle aucun réseau.
import { readFileSync } from 'node:fs';
const cat = JSON.parse(readFileSync(new URL('./icons-catalogue.json', import.meta.url), 'utf8'));
const cost = { 'black-forest-labs/flux.2-pro': 0.03375, 'bytedance/seedream-5.0-pro': 0.09, 'community/chigwell/gpt-image-2': 0.05 };
const total = Object.values(cat.categories).reduce((n, c) => n + c.items.length, 0);
console.log(`Icônes au catalogue : ${total} (${Object.keys(cat.categories).length} catégories)`);
for (const [perSheet, label] of [
  [1, 'icône par image'],
  [9, 'planche 3×3'],
  [16, 'planche 4×4'],
]) {
  const sheets = Object.values(cat.categories).reduce((n, c) => n + Math.ceil(c.items.length / perSheet), 0);
  for (const [model, c] of Object.entries(cost)) {
    const base = sheets * c;
    console.log(
      `${label.padEnd(16)} ${String(sheets).padStart(3)} images × ${model.padEnd(34)} = ${base.toFixed(2)} pollen (+30 % de reprises : ${(base * 1.3).toFixed(2)})`,
    );
  }
}
console.log("Hypothèse : coût par image constant quel que soit le format ; à vérifier par UNE planche d'essai autorisée avant tout lot.");
