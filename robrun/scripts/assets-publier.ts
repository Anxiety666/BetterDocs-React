/**
 * `npm run assets:publier` — publie dans `apps/web/public/game-assets` UNIQUEMENT les images VALIDÉES (licence vérifiée, chemin sûr, empreinte
 * identique) depuis le stockage privé (`storage/assets-staging`, hors `public/`). Phase 13.3 (finalisation 13.2.4).
 *   --simuler   liste ce qui serait copié/retiré sans rien écrire
 *   --retirer   retire de `public/game-assets/items` les fichiers dont l'objet n'est plus validé (réversible : le stockage privé est conservé)
 * Copie atomique (fichier temporaire puis renommage) ; jamais d'image non validée dans `public/`.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createPrisma } from '@robrun/db';
import { ASSET_SIZES, imageVariantPath, isImageDisplayable, stagingRoot, type BatchManifest } from '@robrun/core';

const flag = (n: string): boolean => process.argv.includes(`--${n}`);

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//.test(url)) {
    process.stderr.write('DATABASE_URL est absent ou invalide.\n');
    process.exit(1);
  }
  const prisma = createPrisma(url, { silent: true });
  const staging = stagingRoot();
  const pub = path.resolve('apps/web/public');
  const sources = new Map<string, string>(); // imagePath -> dossier de lot contenant le maître
  const lots = path.join(staging, 'lots');
  if (existsSync(lots)) {
    for (const id of readdirSync(lots).sort()) {
      const mf = path.join(lots, id, 'manifest.json');
      if (!existsSync(mf)) continue;
      const m = JSON.parse(readFileSync(mf, 'utf8')) as BatchManifest;
      for (const e of m.entries) sources.set(`${e.imagePath}|${e.sha256}`, path.join(lots, id, 'items'));
    }
  }
  const rows = await prisma.gameAsset.findMany({
    where: { imageStatus: 'VALIDATED' },
    select: { slug: true, imagePath: true, imageSha256: true, imageStatus: true, licenseStatus: true, license: true },
  });
  let copied = 0;
  const problems: string[] = [];
  for (const r of rows) {
    if (!r.imagePath || !r.imageSha256 || !isImageDisplayable(r)) {
      problems.push(`${r.slug} : non affichable (licence ou chemin)`);
      continue;
    }
    const dir = sources.get(`${r.imagePath}|${r.imageSha256}`);
    if (!dir) {
      problems.push(`${r.slug} : fichier introuvable dans le stockage privé (empreinte différente ?)`);
      continue;
    }
    const master = path.join(dir, path.basename(r.imagePath));
    if (createHash('sha256').update(readFileSync(master)).digest('hex') !== r.imageSha256) {
      problems.push(`${r.slug} : empreinte du fichier différente de la base`);
      continue;
    }
    for (const w of ASSET_SIZES) {
      const rel = w === 384 ? r.imagePath : imageVariantPath(r.imagePath, w);
      const from = path.join(dir, path.basename(rel));
      if (!existsSync(from)) continue;
      const to = path.resolve(pub, `.${rel}`);
      if (!flag('simuler')) {
        mkdirSync(path.dirname(to), { recursive: true });
        const tmp = `${to}.tmp`;
        copyFileSync(from, tmp);
        renameSync(tmp, to);
      }
    }
    copied++;
  }
  let removed = 0;
  if (flag('retirer')) {
    const ok = new Set(rows.map((r) => path.basename(r.imagePath ?? '', '.webp')));
    const dir = path.resolve(pub, 'game-assets/items');
    if (existsSync(dir))
      for (const f of readdirSync(dir)) {
        const base = f.replace(/-(48|96|192)\.webp$/, '').replace(/\.webp$/, '');
        if (!ok.has(base)) {
          if (!flag('simuler')) rmSync(path.join(dir, f), { force: true });
          removed++;
        }
      }
  }
  process.stdout.write(
    `${flag('simuler') ? '[simulation] ' : ''}${copied} image(s) validée(s) publiée(s), ${removed} fichier(s) retiré(s), ${problems.length} problème(s).\n`,
  );
  for (const p of problems) process.stdout.write(`  - ${p}\n`);
  await prisma.$disconnect();
}

void main();
