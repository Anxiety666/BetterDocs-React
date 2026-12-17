import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import sharp from 'sharp';

// Images synthétiques (aucune ressource du jeu) : transparence, doublon, fichier non image.
test('assets-optimize : vignettes WebP avec transparence, doublon et fichier invalide refusés', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assets-in-'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'assets-out-'));
  const tile = await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 0.5 } } })
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(dir, 'Objet Un.png'), tile);
  fs.writeFileSync(path.join(dir, 'copie.png'), tile);
  fs.writeFileSync(path.join(dir, 'faux.png'), 'pas une image');
  const r = spawnSync(
    process.execPath,
    [new URL('../assets-optimize.mjs', import.meta.url).pathname, `--in=${dir}`, `--out=${out}`, '--sizes=48,96'],
    {
      encoding: 'utf8',
    },
  );
  assert.equal(r.status, 0, r.stderr);
  const { manifest, rejected } = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  assert.equal(manifest.length, 1);
  assert.equal(manifest[0].slug, 'objet-un');
  assert.match(manifest[0].sha256, /^[a-f0-9]{64}$/);
  assert.equal(rejected.length, 2);
  assert.ok(rejected.some((x) => /doublon/.test(x.reason)));
  const meta = await sharp(path.join(out, 'objet-un-96.webp')).metadata();
  assert.equal(meta.width, 96);
  assert.equal(meta.height, 96);
  assert.equal(meta.hasAlpha, true);
});
