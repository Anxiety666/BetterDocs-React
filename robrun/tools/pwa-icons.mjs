/**
 * Génère les icônes de l'application installable à partir de l'icône vectorielle EXISTANTE (`apps/web/src/app/icon.svg`) :
 * aucune génération payante, aucun changement de logo ni de marque. Sortie : apps/web/public/pwa/.
 *   node tools/pwa-icons.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const svg = fs.readFileSync(path.join(root, 'apps/web/src/app/icon.svg'), 'utf8');
const out = path.join(root, 'apps/web/public/pwa');
fs.mkdirSync(out, { recursive: true });

// Glyphe seul (sans cadre arrondi) pour les versions « plein cadre » : fond uni + glyphe dans la zone de sécurité (80 %).
const glyph = [...svg.matchAll(/<path[^>]*\/>/g)].map((m) => m[0]).join('');
const full = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#121214"/><g transform="translate(20 20) scale(${scale}) translate(-20 -20)">${glyph}</g></svg>`;

const jobs = [
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['maskable-512.png', full(0.8), 512],
  ['apple-touch-icon.png', full(0.9), 180],
];
for (const [name, src, size] of jobs) {
  await sharp(Buffer.from(src), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(out, name));
  console.log(name, size);
}
