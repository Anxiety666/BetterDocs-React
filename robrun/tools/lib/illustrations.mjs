// Pipeline d'illustrations : WebP (Sharp) et SVG (SVGO). Fonctions pures, testées par tools/test/illustrations.test.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { optimize } from 'svgo';

/** Noms attendus (docs/ILLUSTRATIONS-A-FOURNIR.md + connexion). Un autre nom est signalé, pas refusé. */
export const KNOWN_NAMES = ['home', 'login', 'wiki', 'academy', 'strategy', 'live', 'intel', 'ops', 'admin', 'clan'];
export const RASTER_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.tif', '.tiff']);

export const DEFAULTS = {
  wideWidth: 2560, // largeur du bandeau large (@2x, affiché ≈ 1280)
  minWideWidth: 1536, // en dessous : refusé. 1536 = résolution native de FLUX.2 Pro ; aucun agrandissement artificiel (withoutEnlargement)
  telWidth: 1200,
  telHeight: 700,
  budgetWide: 120 * 1024, // scène photographique sombre (pluie, brume) : 80 Ko imposait une qualité trop basse ; total site toujours ≤ 500 Ko
  budgetTel: 60 * 1024,
  minPsnr: 32, // dB, comparaison avec l'original redimensionné à la même taille
  qualityMax: 80,
  qualityMin: 45,
};

export function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** PSNR (dB) entre deux images de même taille (canaux RGB, 8 bits). Plus c'est haut, plus c'est fidèle ; ≥ 32 dB : dégradation peu visible. */
export async function psnr(bufA, bufB) {
  const [a, b] = await Promise.all(
    [bufA, bufB].map((b2) => sharp(b2).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })),
  );
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) throw new Error('dimensions différentes');
  let se = 0;
  for (let i = 0; i < a.data.length; i += 1) {
    const d = a.data[i] - b.data[i];
    se += d * d;
  }
  const mse = se / a.data.length;
  return mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);
}

/** Encode en WebP en cherchant la plus haute qualité qui tient dans le budget. Métadonnées (EXIF, ICC, XMP) toujours supprimées. */
async function encodeWithinBudget(pipelineBuf, budget, opts) {
  let last = null;
  for (let q = opts.qualityMax; q >= opts.qualityMin; q -= 4) {
    const out = await sharp(pipelineBuf).webp({ quality: q, effort: 6, smartSubsample: true }).toBuffer();
    last = { out, quality: q };
    if (out.length <= budget) return { ...last, withinBudget: true };
  }
  return { ...last, withinBudget: false };
}

/**
 * Traite un raster : orientation EXIF appliquée puis supprimée, sRGB, redimensionnement (jamais d'agrandissement),
 * WebP sous budget, contrôle de fidélité. `kind` = 'wide' | 'tel'. Retourne { buffer, width, height, bytes, quality, psnr, problems }.
 */
export async function processRaster(input, kind, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const problems = [];
  const meta = await sharp(input).metadata();
  const oriented = await sharp(input).rotate().toColourspace('srgb').toBuffer({ resolveWithObject: true });
  const srcW = oriented.info.width;
  if (kind === 'wide' && srcW < opts.minWideWidth) problems.push(`largeur ${srcW}px < ${opts.minWideWidth}px minimum`);
  const target =
    kind === 'wide' ? { width: Math.min(srcW, opts.wideWidth) } : { width: opts.telWidth, height: opts.telHeight, fit: 'cover' };
  if (kind === 'tel' && srcW < opts.telWidth) target.width = srcW;
  const resized = await sharp(oriented.data)
    .resize({ ...target, withoutEnlargement: true })
    .toBuffer({ resolveWithObject: true });
  const budget = kind === 'wide' ? opts.budgetWide : opts.budgetTel;
  const enc = await encodeWithinBudget(resized.data, budget, opts);
  if (!enc.withinBudget)
    problems.push(
      `poids ${(enc.out.length / 1024).toFixed(1)} Ko > budget ${(budget / 1024).toFixed(0)} Ko (qualité minimale ${opts.qualityMin} atteinte)`,
    );
  const decoded = await sharp(enc.out).png().toBuffer();
  const reference = await sharp(resized.data).png().toBuffer();
  const quality = await psnr(reference, decoded);
  if (quality < opts.minPsnr) problems.push(`fidélité ${quality.toFixed(1)} dB < ${opts.minPsnr} dB`);
  const outMeta = await sharp(enc.out).metadata();
  if (outMeta.exif || outMeta.icc || outMeta.xmp) problems.push('métadonnées encore présentes');
  return {
    buffer: enc.out,
    width: outMeta.width,
    height: outMeta.height,
    bytes: enc.out.length,
    quality: enc.quality,
    psnr: Number(quality.toFixed(1)),
    sourceFormat: meta.format,
    sourceWidth: meta.width,
    sourceHeight: meta.height,
    problems,
  };
}

/** Éléments et attributs refusés dans un SVG servi par le site (CSP, XSS) : aucun script, aucune ressource externe. */
export function svgDangers(svg) {
  const d = [];
  if (/<script[\s>/]/i.test(svg)) d.push('balise <script>');
  if (/<foreignObject[\s>/]/i.test(svg)) d.push('balise <foreignObject>');
  if (/\son[a-z]+\s*=/i.test(svg)) d.push('gestionnaire d’événement (onload…)');
  if (/(?:href|src)\s*=\s*["']\s*(?:https?:)?\/\//i.test(svg)) d.push('ressource externe (href/src http)');
  if (/url\(\s*["']?\s*(?:https?:)?\/\//i.test(svg)) d.push('url() externe');
  if (/javascript:/i.test(svg)) d.push('URL javascript:');
  return d;
}

/** Optimise un SVG (SVGO, multipasse), conserve viewBox, retire commentaires/métadonnées. Refuse un SVG dangereux. */
export function processSvg(text, options = {}) {
  const opts = { budget: 40 * 1024, ...options };
  const problems = svgDangers(text).map((p) => `SVG dangereux : ${p}`);
  if (problems.length) return { text: null, bytes: 0, before: Buffer.byteLength(text), problems };
  const res = optimize(text, {
    multipass: true,
    plugins: [{ name: 'preset-default', params: { overrides: { removeViewBox: false } } }, 'removeDimensions', 'removeScripts'],
  });
  const bytes = Buffer.byteLength(res.data);
  if (!/viewBox=/.test(res.data)) problems.push('viewBox absent : le SVG ne s’adaptera pas à son cadre');
  if (bytes > opts.budget) problems.push(`poids ${(bytes / 1024).toFixed(1)} Ko > budget ${(opts.budget / 1024).toFixed(0)} Ko`);
  return { text: res.data, bytes, before: Buffer.byteLength(text), problems };
}

/** Garde : le dossier de sortie ne doit être ni le dossier d'originaux ni l'un de ses sous-dossiers (jamais d'écrasement des originaux). */
export function assertSafeOutput(inDir, outDir) {
  const a = path.resolve(inDir);
  const b = path.resolve(outDir);
  if (b === a || b.startsWith(a + path.sep)) throw new Error(`Sortie refusée : ${b} est dans le dossier des originaux ${a}`);
}
