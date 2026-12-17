/**
 * Optimisation des images du catalogue central (phase 13.2.3) — AUCUNE image du jeu n'est fournie par ce dépôt.
 *   node tools/assets-optimize.mjs --in=<dossier> --out=<dossier> [--sizes=48,96,192,384] [--max-bytes=4000000]
 * Pour chaque PNG/WebP/AVIF du dossier source : validation (format réel, dimensions, poids), déduplication par empreinte SHA-256, vignettes WebP
 * en plusieurs largeurs (transparence conservée), manifeste JSON (empreinte, tailles, poids). Ne télécharge rien, ne modifie jamais la source.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const inDir = arg('in');
const outDir = arg('out');
const sizes = arg('sizes', '48,96,192,384').split(',').map(Number);
const maxBytes = Number(arg('max-bytes', '4000000'));
if (!inDir || !outDir || sizes.some((n) => !Number.isInteger(n) || n < 16 || n > 2048)) {
  process.stderr.write('Usage : --in=<dossier> --out=<dossier> [--sizes=48,96,192,384]\n');
  process.exit(1);
}
const OK = new Set(['png', 'webp', 'avif']);
const slugOf = (f) =>
  path
    .basename(f, path.extname(f))
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-');

mkdirSync(outDir, { recursive: true });
const seen = new Map();
const manifest = [];
const rejected = [];
for (const f of readdirSync(inDir).sort()) {
  const file = path.join(inDir, f);
  let bytes;
  try {
    bytes = readFileSync(file);
  } catch {
    continue;
  }
  if (bytes.length > maxBytes) {
    rejected.push({ file: f, reason: 'trop volumineux' });
    continue;
  }
  let meta;
  try {
    meta = await sharp(bytes).metadata();
  } catch {
    rejected.push({ file: f, reason: 'image illisible' });
    continue;
  }
  if (!OK.has(meta.format ?? '') || !meta.width || !meta.height || meta.width > 4096 || meta.height > 4096) {
    rejected.push({ file: f, reason: `format ou dimensions refusés (${meta.format ?? '?'} ${meta.width}×${meta.height})` });
    continue;
  }
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (seen.has(sha)) {
    rejected.push({ file: f, reason: `doublon de ${seen.get(sha)}` });
    continue;
  }
  const slug = slugOf(f);
  seen.set(sha, slug);
  const variants = [];
  for (const w of sizes) {
    const out = await sharp(bytes)
      .resize(w, w, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 82, alphaQuality: 90, effort: 5 })
      .toBuffer();
    const name = `${slug}-${w}.webp`;
    writeFileSync(path.join(outDir, name), out);
    variants.push({ width: w, file: name, bytes: out.length });
  }
  manifest.push({ slug, sha256: sha, source: { width: meta.width, height: meta.height, hasAlpha: !!meta.hasAlpha }, variants });
}
writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ manifest, rejected }, null, 2));
const tot = Object.fromEntries(
  sizes.map((w) => [w, manifest.reduce((s, m) => s + (m.variants.find((v) => v.width === w)?.bytes ?? 0), 0)]),
);
process.stdout.write(
  `${manifest.length} image(s) traitée(s), ${rejected.length} refusée(s). Poids total par largeur : ${JSON.stringify(tot)}\n`,
);
