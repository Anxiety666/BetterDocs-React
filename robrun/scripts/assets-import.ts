/**
 * `npm run assets:import` — importation PAR LOTS d'images déjà autorisées (phase 13.2.4). Aucune image n'est fournie ni téléchargée par le dépôt.
 *   --dir=<dossier>            fichiers .png/.webp/.avif nommés par identifiant (slug ou identifiant d'icône source), jamais par nom d'affichage
 *   --apercu                   plan + planche d'aperçu HTML (aucune écriture dans le site ni en base) ; --apercu-dir=<dossier> (défaut tools/reports/assets-import)
 *   --appliquer                optimise (WebP 48/96/192/384, transparence), écrit dans apps/web/public/game-assets/items/ et PROPOSE les images en base
 *   --fichier=items.json       catalogue hors ligne (données MetaForge brutes) au lieu de la base ; --remplacer = autorise le remplacement d'images validées
 * Jamais de validation ici : elle se fait dans /admin/ressources (aperçu, licence décrite, validation groupée).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createPrisma } from '@robrun/db';
import {
  IMPORT_REASON_LABEL,
  applyImportPlan,
  imageVariantPath,
  planImport,
  toAssetDraft,
  type CatalogRef,
  type ImportPlanEntry,
  type RawCatalogItem,
} from '@robrun/core';

const arg = (n: string): string | undefined => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3);
const flag = (n: string): boolean => process.argv.includes(`--${n}`);
const SIZES = [48, 96, 192, 384] as const;
const MAX_BYTES = 6_000_000;
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

interface SharpImage {
  metadata(): Promise<{ format?: string; width?: number; height?: number }>;
  resize(w: number, h: number, o: object): { webp(o: object): { toBuffer(): Promise<Buffer> } };
}
type SharpLike = (input: Buffer) => SharpImage;

async function main(): Promise<void> {
  const dir = arg('dir');
  if (!dir || (!flag('apercu') && !flag('appliquer'))) {
    process.stderr.write('Usage : --dir=<dossier> (--apercu | --appliquer) [--fichier=items.json] [--remplacer]\n');
    process.exit(1);
  }
  const sharp = createRequire(path.resolve('tools/package.json'))('sharp') as SharpLike;
  const dbUrl = process.env.DATABASE_URL;
  const needsDb = flag('appliquer') || !arg('fichier');
  if (needsDb && (!dbUrl || !/^postgres(ql)?:\/\//.test(dbUrl))) {
    process.stderr.write('DATABASE_URL est absent ou invalide.\n');
    process.exit(1);
  }
  const prisma = needsDb && dbUrl ? createPrisma(dbUrl, { silent: true }) : null;
  let catalog: CatalogRef[];
  if (arg('fichier')) {
    const raw = JSON.parse(readFileSync(arg('fichier')!, 'utf8')) as { items: RawCatalogItem[] };
    catalog = raw.items.map((i) => {
      const d = toAssetDraft(i);
      return { slug: d.slug, externalId: d.externalId, imageStatus: 'MISSING', imageSha256: null };
    });
  } else {
    catalog = await prisma!.gameAsset.findMany({ select: { slug: true, externalId: true, imageStatus: true, imageSha256: true } });
  }

  const sources = new Map<string, Buffer>();
  const rejected: { file: string; reason: string }[] = [];
  for (const f of readdirSync(dir).sort()) {
    if (!/\.(png|webp|avif)$/i.test(f)) continue;
    const bytes = readFileSync(path.join(dir, f));
    if (bytes.length > MAX_BYTES) {
      rejected.push({ file: f, reason: 'fichier trop volumineux' });
      continue;
    }
    try {
      const m = await sharp(bytes).metadata();
      if (!m.width || !m.height || m.width > 4096 || m.height > 4096 || !['png', 'webp', 'heif', 'avif'].includes(m.format ?? '')) {
        rejected.push({ file: f, reason: 'format ou dimensions refusés' });
        continue;
      }
    } catch {
      rejected.push({ file: f, reason: 'image illisible' });
      continue;
    }
    sources.set(f, bytes);
  }

  const plan: ImportPlanEntry[] = planImport(
    [...sources].map(([file, b]) => ({ file, sha256: createHash('sha256').update(b).digest('hex') })),
    catalog,
    { replaceValidated: flag('remplacer') },
  );
  const todo = plan.filter((e) => e.action !== 'skip' && e.slug);

  // Optimisation : en prévisualisation, uniquement la vignette 96 en mémoire ; à l'application, les 4 largeurs sur disque.
  const webp = async (b: Buffer, w: number): Promise<Buffer> =>
    sharp(b)
      .resize(w, w, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 82, alphaQuality: 90, effort: 5 })
      .toBuffer();
  const thumbs = new Map<string, string>();
  const written: { slug: string; imagePath: string; sha256: string }[] = [];
  let bytesTotal = 0;
  const outRoot = path.resolve('apps/web/public/game-assets/items');
  if (flag('appliquer')) mkdirSync(outRoot, { recursive: true });
  for (const e of todo) {
    const src = sources.get(e.file)!;
    if (flag('appliquer')) {
      const master = await webp(src, 384);
      const imagePath = `/game-assets/items/${e.slug}.webp`;
      writeFileSync(path.join(outRoot, `${e.slug}.webp`), master);
      bytesTotal += master.length;
      for (const w of SIZES.filter((s) => s !== 384)) {
        const v = await webp(src, w);
        writeFileSync(path.resolve('apps/web/public', `.${imageVariantPath(imagePath, w)}`), v);
        bytesTotal += v.length;
      }
      written.push({ slug: e.slug!, imagePath, sha256: createHash('sha256').update(master).digest('hex') });
    } else {
      thumbs.set(e.file, `data:image/webp;base64,${(await webp(src, 96)).toString('base64')}`);
    }
  }

  if (flag('appliquer')) {
    const res = await applyImportPlan(prisma!, written, { discordId: 'import-par-lot', name: 'assets:import' });
    process.stdout.write(
      `Propositions enregistrées : ${res.done.length} · échecs : ${res.failed.length} · poids écrit : ${(bytesTotal / 1024).toFixed(0)} Ko\n`,
    );
    process.stdout.write('Rien n’est affiché : validez le lot dans /admin/ressources (licence décrite).\n');
  } else {
    const outDir = path.resolve(arg('apercu-dir') ?? 'tools/reports/assets-import');
    mkdirSync(outDir, { recursive: true });
    const row = (e: ImportPlanEntry): string =>
      `<tr class="${e.action === 'skip' ? 'skip' : 'ok'}"><td>${thumbs.has(e.file) ? `<img src="${thumbs.get(e.file)}" width="64" height="64" alt="">` : ''}</td><td>${esc(e.file)}</td><td>${esc(e.slug ?? '—')}</td><td>${esc(IMPORT_REASON_LABEL[e.reason])}${e.candidates.length > 1 ? ` (${esc(e.candidates.join(', '))})` : ''}</td></tr>`;
    writeFileSync(
      path.join(outDir, 'apercu.html'),
      `<!doctype html><meta charset="utf-8"><title>Aperçu d’importation</title><style>body{font:14px system-ui;background:#111;color:#eee;padding:16px}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #333;padding:6px}.skip{opacity:.6}img{background:#222}</style><h1>Aperçu d’importation (rien n’est écrit)</h1><p>${todo.length} prêt(s) · ${plan.length - todo.length} ignoré(s) · ${rejected.length} illisible(s)</p><table>${plan.map(row).join('')}</table>`,
    );
    writeFileSync(path.join(outDir, 'plan.json'), JSON.stringify({ plan, rejected }, null, 2));
    process.stdout.write(
      `Aperçu : ${todo.length} prêt(s), ${plan.length - todo.length} ignoré(s), ${rejected.length} illisible(s) → ${path.join(outDir, 'apercu.html')}\n`,
    );
  }
  await prisma?.$disconnect();
}

void main();
