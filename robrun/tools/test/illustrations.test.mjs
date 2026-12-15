import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import sharp from 'sharp';
import { assertSafeOutput, processRaster, processSvg, psnr, sha256, svgDangers } from '../lib/illustrations.mjs';

// Image synthétique sombre avec dégradé et léger bruit (aucune œuvre réelle).
async function synthetic(w, h, withExif = false) {
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 3;
      const n = (x * 31 + y * 17) % 7;
      raw[i] = 20 + Math.floor((x / w) * 90) + n;
      raw[i + 1] = 18 + Math.floor((y / h) * 60) + n;
      raw[i + 2] = 30 + Math.floor(((x + y) / (w + h)) * 70);
    }
  }
  let img = sharp(raw, { raw: { width: w, height: h, channels: 3 } });
  if (withExif) img = img.withExif({ IFD0: { Copyright: 'test' } });
  return img.png().toBuffer();
}

test('raster large : WebP sous budget, sans métadonnées, fidèle, jamais agrandi', async () => {
  const input = await synthetic(2400, 800, true);
  const r = await processRaster(input, 'wide');
  assert.deepEqual(r.problems, []);
  assert.ok(r.bytes <= 120 * 1024, `poids ${r.bytes}`);
  assert.equal(r.width, 2400); // pas d'agrandissement vers 2560
  assert.ok(r.psnr >= 32);
  const m = await sharp(r.buffer).metadata();
  assert.equal(m.format, 'webp');
  assert.ok(!m.exif && !m.icc && !m.xmp);
});

test('raster trop petit : refusé', async () => {
  const r = await processRaster(await synthetic(800, 300), 'wide');
  assert.ok(r.problems.some((p) => p.includes('largeur')));
});

test('variante téléphone : 1200×700', async () => {
  const r = await processRaster(await synthetic(2560, 840), 'tel');
  assert.equal(r.width, 1200);
  assert.equal(r.height, 700);
  assert.ok(r.bytes <= 60 * 1024);
});

test('psnr : identique = 99, très différent = faible', async () => {
  const a = await synthetic(64, 64);
  assert.equal(await psnr(a, a), 99);
  const b = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#ffffff' } })
    .png()
    .toBuffer();
  assert.ok((await psnr(a, b)) < 15);
});

test('SVG : optimisé, viewBox conservé ; dangereux refusé', () => {
  const ok =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><!-- c --><metadata>x</metadata><circle cx="32" cy="32" r="20" fill="#e5483a"/></svg>';
  const r = processSvg(ok);
  assert.deepEqual(r.problems, []);
  assert.ok(r.bytes < Buffer.byteLength(ok));
  assert.match(r.text, /viewBox/);
  for (const bad of [
    '<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>',
    '<svg viewBox="0 0 1 1" onload="x()"></svg>',
    '<svg viewBox="0 0 1 1"><image href="https://exemple.test/a.png"/></svg>',
    '<svg viewBox="0 0 1 1"><foreignObject/></svg>',
  ]) {
    assert.ok(svgDangers(bad).length > 0, bad);
    assert.equal(processSvg(bad).text, null);
  }
});

test('sortie refusée dans le dossier des originaux', () => {
  assert.throws(() => assertSafeOutput('/a/orig', '/a/orig'));
  assert.throws(() => assertSafeOutput('/a/orig', '/a/orig/sortie'));
  assert.doesNotThrow(() => assertSafeOutput('/a/orig', '/a/sortie'));
});

test('CLI : originaux intacts, sorties créées, mode --check sans écriture', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'illu-'));
  const inDir = path.join(dir, 'in');
  const outDir = path.join(dir, 'out');
  fs.mkdirSync(inDir);
  const orig = path.join(inDir, 'login.png');
  fs.writeFileSync(orig, await synthetic(2560, 840));
  const h = sha256(orig);
  const cli = path.resolve(import.meta.dirname, '../illustrations.mjs');
  const check = spawnSync('node', [cli, `--in=${inDir}`, `--out=${outDir}`, '--check'], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stdout + check.stderr);
  assert.ok(!fs.existsSync(outDir));
  const run = spawnSync('node', [cli, `--in=${inDir}`, `--out=${outDir}`], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.deepEqual(fs.readdirSync(outDir).sort(), ['login-tel.webp', 'login.webp']);
  assert.equal(sha256(orig), h);
  const bad = spawnSync('node', [cli, `--in=${inDir}`, `--out=${inDir}`], { encoding: 'utf8' });
  assert.notEqual(bad.status, 0);
  assert.equal(sha256(orig), h);
});
