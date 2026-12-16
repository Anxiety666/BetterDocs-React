// Prépare les illustrations originales fournies pour le site. Usage :
//   node illustrations.mjs [--in=../assets/illustrations/originaux] [--out=../apps/web/public/scenes] [--check] [--force]
// Les ORIGINAUX ne sont jamais modifiés ni écrasés (empreinte vérifiée avant/après). --check : contrôle sans rien écrire.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULTS, KNOWN_NAMES, RASTER_EXT, assertSafeOutput, processRaster, processSvg, sha256 } from './lib/illustrations.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const flag = (n) => process.argv.includes(`--${n}`);
const IN = path.resolve(arg('in', '../assets/illustrations/originaux'));
const OUT = path.resolve(arg('out', '../apps/web/public/scenes'));
const CHECK = flag('check');
const FORCE = flag('force');
// Phase 12.9.4 : 7 scènes (une seule est chargée par page, ≈ 150 Ko max avec la variante téléphone) : plafond total relevé de 500 à 1100 Ko.
const TOTAL_BUDGET = 1100 * 1024;

assertSafeOutput(IN, OUT);
if (!fs.existsSync(IN)) {
  console.log(`Aucun dossier d'originaux (${IN}). Rien à faire.`);
  process.exit(0);
}
const files = fs
  .readdirSync(IN)
  .filter((f) => !f.startsWith('.') && (RASTER_EXT.has(path.extname(f).toLowerCase()) || path.extname(f).toLowerCase() === '.svg'));
if (files.length === 0) {
  console.log(`Aucune illustration dans ${IN}.`);
  process.exit(0);
}
const before = new Map(files.map((f) => [f, sha256(path.join(IN, f))]));
const rows = [];
let failures = 0;
const stems = new Set(files.map((f) => path.parse(f).name));
if (!CHECK) fs.mkdirSync(OUT, { recursive: true });

for (const f of files) {
  const { name, ext } = path.parse(f);
  const lower = ext.toLowerCase();
  const isTel = name.endsWith('-tel');
  const base = isTel ? name.slice(0, -4) : name;
  const notes = [];
  if (!KNOWN_NAMES.includes(base)) notes.push(`nom inattendu (attendus : ${KNOWN_NAMES.join(', ')})`);
  let row;
  if (lower === '.svg') {
    const r = processSvg(fs.readFileSync(path.join(IN, f), 'utf8'));
    if (r.text !== null && !CHECK) fs.writeFileSync(path.join(OUT, `${name}.svg`), r.text);
    row = { fichier: f, sortie: `${name}.svg`, dims: '—', avant: r.before, apres: r.bytes, detail: 'SVGO', problems: r.problems };
  } else {
    const input = fs.readFileSync(path.join(IN, f));
    const r = await processRaster(input, isTel ? 'tel' : 'wide');
    if (!CHECK) fs.writeFileSync(path.join(OUT, `${name}.webp`), r.buffer);
    row = {
      fichier: f,
      sortie: `${name}.webp`,
      dims: `${r.width}×${r.height}`,
      avant: input.length,
      apres: r.bytes,
      detail: `q${r.quality}, ${r.psnr} dB`,
      problems: r.problems,
    };
    // Variante téléphone dérivée si aucune version dédiée n'est fournie (recadrage centré : à relire).
    if (!isTel && !stems.has(`${name}-tel`)) {
      const t = await processRaster(input, 'tel');
      if (!CHECK) fs.writeFileSync(path.join(OUT, `${name}-tel.webp`), t.buffer);
      rows.push({
        fichier: `${f} (dérivée)`,
        sortie: `${name}-tel.webp`,
        dims: `${t.width}×${t.height}`,
        avant: input.length,
        apres: t.bytes,
        detail: `q${t.quality}, ${t.psnr} dB — recadrage centré, à relire`,
        problems: t.problems,
        notes: [],
      });
    }
  }
  row.notes = notes;
  rows.push(row);
}
const total = rows.reduce((n, r) => n + r.apres, 0);
for (const r of rows) {
  failures += r.problems.length ? 1 : 0;
  console.log(
    `${r.problems.length ? 'ÉCHEC' : 'ok   '} ${r.fichier.padEnd(34)} → ${r.sortie.padEnd(20)} ${r.dims.padEnd(10)} ${(r.avant / 1024).toFixed(0).padStart(6)} Ko → ${(r.apres / 1024).toFixed(1).padStart(6)} Ko  ${r.detail}`,
  );
  for (const p of r.problems) console.log(`      ✗ ${p}`);
  for (const n of r.notes) console.log(`      ! ${n}`);
}
console.log(
  `Total sorties : ${(total / 1024).toFixed(1)} Ko (budget conseillé ${TOTAL_BUDGET / 1024} Ko)${total > TOTAL_BUDGET ? ' — DÉPASSÉ' : ''}`,
);
if (total > TOTAL_BUDGET) failures += 1;
// Les originaux doivent être strictement inchangés.
for (const [f, h] of before) {
  if (sha256(path.join(IN, f)) !== h) {
    console.error(`ALERTE : l'original ${f} a changé pendant le traitement.`);
    failures += 1;
  }
}
const MANIFEST = path.resolve(OUT, '../../src/lib/scenes-manifest.ts');
if (!CHECK && fs.existsSync(path.dirname(MANIFEST))) {
  // Manifeste lu par ScenePhoto : seules les illustrations réellement présentes sont demandées au navigateur.
  const present = fs.readdirSync(OUT).filter((f) => f.endsWith('.webp'));
  const names = [...new Set(present.map((f) => f.replace(/(-tel)?\.webp$/, '')))].sort();
  const body = names.map((n) => `  ${JSON.stringify(n)}: { tel: ${present.includes(`${n}-tel.webp`)} },`).join('\n');
  fs.writeFileSync(
    MANIFEST,
    `/**\n * Illustrations photographiques disponibles dans \`public/scenes/\` (généré par \`node tools/illustrations.mjs\`, ne pas éditer à la main).\n * \`ScenePhoto\` ne demande une image que si elle figure ici : aucun appel réseau en 404 tant qu'une illustration n'existe pas.\n * \`tel\` = variante téléphone dédiée ou dérivée disponible.\n */\nexport const SCENE_PHOTOS: Readonly<Record<string, { tel: boolean }>> = {${body ? `\n${body}\n` : ''}};\n`,
  );
}
console.log(
  CHECK
    ? 'Mode contrôle : aucun fichier écrit.'
    : `Sorties écrites dans ${OUT} (${FORCE ? 'écrasement des sorties autorisé' : 'sorties régénérables'}). Originaux intacts.`,
);
process.exit(failures ? 1 : 0);
