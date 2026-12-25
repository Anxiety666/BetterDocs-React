/**
 * Galeries de la phase 13.7.1 (LECTURE SEULE, aucune dépense) :
 *   DATABASE_URL=postgresql://…/robrun_recette_test npx tsx scripts/graphics-131-galleries.ts
 * Écrit `docs/galerie-armurerie-13-7-1/` (46 armes, avant/après) et `docs/inventaire-objets-13-7-1/` (495 objets, avant/après), pages autonomes avec leurs images.
 * « Avant » = la règle de la phase 13.7 (`git show HEAD:…/glyph-kind.ts` au moment de la génération, passé en argument `--avant=<fichier>`) ; « après » = la règle actuelle.
 */
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPrisma } from '@robrun/db';
import { ARMORY_ART, ARMORY_FAMILIES, glyphArtId, glyphKindOf } from '../apps/web/src/lib/glyph-kind';

const url = process.env.DATABASE_URL ?? '';
if (!/test|demo/i.test(url)) throw new Error('DATABASE_URL (base de test ou de démonstration) requis.');
const avantArg = process.argv.find((a) => a.startsWith('--avant='))?.slice(8);
if (!avantArg) throw new Error('--avant=<copie de glyph-kind.ts de la phase 13.7> requis.');
const ICONS = resolve('apps/web/public/icons');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
const STYLE = `<style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#16161a;color:#e8e6df;font:15px/1.5 system-ui,sans-serif;padding:24px 28px}h1{font-size:22px;margin:0 0 4px}p.n{color:#a9a69b;max-width:70ch;margin:0 0 20px}.bar{display:flex;gap:12px;align-items:center;margin:0 0 18px;flex-wrap:wrap}input[type=search]{background:#1f1f25;border:1px solid #34343c;border-radius:8px;color:inherit;padding:8px 12px;min-width:260px}label{color:#a9a69b}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}.c{background:#1d1d23;border:1px solid #2e2e36;border-radius:12px;padding:10px}.c b{display:block;font-weight:500;overflow-wrap:anywhere}.c small{color:#a9a69b;display:block;overflow-wrap:anywhere}.pair{display:flex;gap:6px;margin-top:8px}.pair figure{margin:0;flex:1;text-align:center}.pair img{width:100%;aspect-ratio:1/1;object-fit:contain;background:#101014;border-radius:8px}.pair figcaption{font-size:11px;color:#a9a69b}.row{display:grid;grid-template-columns:150px repeat(4,1fr);gap:10px;align-items:center;margin:0 0 10px}.row img{width:100%;aspect-ratio:2/1;object-fit:contain;background:#101014;border-radius:8px}.row figcaption{text-align:center;font-size:12px;color:#a9a69b}.row figure{margin:0}.hide{display:none}@media(max-width:700px){.row{grid-template-columns:1fr 1fr}}</style>`;
const note =
  '<p class="n">Illustrations ORIGINALES générées par IA, génériques : ce ne sont pas des images du jeu ROB RUN. Site privé uniquement.</p>';

function copy(dir: string, id: string, size = 256): string {
  const src = resolve(ICONS, `${id}-${size}.webp`);
  const name = `${id}.webp`;
  if (existsSync(src)) copyFileSync(src, resolve(dir, 'img', name));
  return `img/${name}`;
}

async function main(): Promise<void> {
  const avant = (await import(resolve(avantArg!))) as { glyphArtId: typeof glyphArtId; glyphKindOf: typeof glyphKindOf };
  const db = createPrisma(url, { silent: true });
  // 1. Armurerie
  const A = resolve('docs/galerie-armurerie-13-7-1');
  rmSync(A, { recursive: true, force: true });
  mkdirSync(resolve(A, 'img'), { recursive: true });
  const rowsA = Object.entries(ARMORY_FAMILIES).map(([fam, mks]) => {
    return { fam, mks };
  });
  const famOld: Record<string, string> = {
    'rc-5-56': 'arme-fusil-ar',
    'drm-14': 'arme-fusil-combat',
    'star-h': 'arme-fusil-bullpup',
    'sr-reaper': 'arme-fusil-tireur',
    'kl-545': 'arme-fusil-standard',
    'lm-249': 'arme-fusil-mitrailleuse',
    cb45: 'arme-pm-compact',
    'jp-7': 'arme-pm-machine-pistol',
    'mc-10': 'arme-pm-minuscule',
    pdw90: 'arme-pm-bullpup',
    'ap-scalar': 'arme-pm-moderne',
    'harris-500': 'arme-pompe-classique',
    'tag-12k': 'arme-pompe-combat',
    'ordr-12': 'arme-pompe-double',
    'dp-9': 'arme-pistolet-service',
    'lbr-44': 'arme-pistolet-compact',
    'vulture-50': 'arme-pistolet-lourd',
  };
  const htmlA = rowsA
    .map(({ fam, mks }) => {
      const cells = [1, 2, 3]
        .map((m) =>
          mks.includes(m)
            ? `<figure><img src="${copy(A, `arme-${fam}-mk${m}`)}" alt="${esc(fam)} Mk${m}" loading="lazy"><figcaption>Mk${m}</figcaption></figure>`
            : '<figure></figure>',
        )
        .join('');
      return `<div class="row"><b>${esc(fam.toUpperCase())}</b><figure><img src="${copy(A, famOld[fam] ?? 'objet-caisse')}" alt="avant" loading="lazy"><figcaption>avant (classe)</figcaption></figure>${cells}</div>`;
    })
    .join('\n');
  writeFileSync(
    resolve(A, 'index.html'),
    `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Galerie de l'armurerie — 13.7.1</title><meta name="viewport" content="width=device-width,initial-scale=1">${STYLE}<h1>Armurerie illustrée : ${ARMORY_ART.length} armes</h1>${note}<p class="n">Mk1 : acier et noir mat · Mk2 : vert olive et laiton · Mk3 : noir et or gravé. La silhouette est commune à une famille.</p>${htmlA}</html>`,
  );

  // 2. Inventaire des objets
  const I = resolve('docs/inventaire-objets-13-7-1');
  rmSync(I, { recursive: true, force: true });
  mkdirSync(resolve(I, 'img'), { recursive: true });
  const rows = await db.knowledgeEntry.findMany({
    where: { kind: { in: ['WEAPON', 'ITEM', 'ARMOR', 'VEHICLE', 'KEY'] } },
    select: { slug: true, kind: true, category: true, data: true, nameEn: true },
    orderBy: { slug: 'asc' },
  });
  let changed = 0;
  const ids = new Set<string>();
  const cards = rows.map((r) => {
    const type = (r.data as { type?: string } | null)?.type ?? null;
    const kind = glyphKindOf(type, r.category);
    const before = avant.glyphArtId(avant.glyphKindOf(type, r.category), r.slug);
    const after = glyphArtId(kind, r.slug);
    if (before !== after) changed++;
    if (after) ids.add(after);
    const img = (id: string | null) =>
      id
        ? `<figure><img src="${copy(I, id)}" alt="" loading="lazy"><figcaption>${esc(id)}</figcaption></figure>`
        : '<figure><figcaption>silhouette</figcaption></figure>';
    return `<div class="c" data-changed="${before !== after ? 1 : 0}" data-s="${esc(`${r.slug} ${r.nameEn}`.toLowerCase())}"><b>${esc(r.nameEn)}</b><small>${esc(r.slug)} · ${esc(kind)}</small><div class="pair">${img(before)}${img(after)}</div></div>`;
  });
  const script = `<script>const q=document.getElementById('q'),o=document.getElementById('o');function f(){const t=q.value.toLowerCase();document.querySelectorAll('.c').forEach(c=>c.classList.toggle('hide',!(c.dataset.s.includes(t)&&(!o.checked||c.dataset.changed==='1'))))}q.oninput=o.onchange=f</script>`;
  writeFileSync(
    resolve(I, 'index.html'),
    `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Inventaire illustré — 13.7.1</title><meta name="viewport" content="width=device-width,initial-scale=1">${STYLE}<h1>Inventaire illustré : ${rows.length} objets, ${ids.size} illustrations distinctes</h1>${note}<p class="n">Pour chaque objet : à gauche l'illustration de la phase 13.7 (avant), à droite celle d'aujourd'hui (après). ${changed} objets ont changé d'illustration.</p><div class="bar"><input id="q" type="search" placeholder="Filtrer (nom ou identifiant)"><label><input id="o" type="checkbox"> seulement ceux qui ont changé</label></div><div class="grid">${cards.join('\n')}</div>${script}</html>`,
  );
  console.log(
    JSON.stringify({ armes: ARMORY_ART.length, objets: rows.length, illustrationsDistinctes: ids.size, objetsModifies: changed }),
  );
  await db.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
