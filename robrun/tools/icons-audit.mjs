#!/usr/bin/env node
// Audit LOCAL (aucun réseau, aucune dépense) de la bibliothèque d'icônes premium : fichiers, variantes, usages dans le code.
// Usage : node tools/icons-audit.mjs [--json=docs/ressources/audit-icones-13-6-1.json]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const prov0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/illustrations/premium-13-4-2/provenance.json'), 'utf8'));
const prov1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/illustrations/premium-13-6-1/provenance.json'), 'utf8'));
// 13.6.1 : les 4 icônes refusées en 13.4.2 ont été régénérées (lot A) ; la provenance des deux phases s'additionne.
const prov = {
  retenues: { ...prov0.retenues, ...prov1.retenues },
  refusees: Object.fromEntries(Object.entries(prov0.refusees ?? {}).filter(([id]) => !(id in prov1.retenues))),
};
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/web/src/lib/game-icons.manifest.json'), 'utf8'));
const mIds = new Set(Array.isArray(manifest) ? manifest.map((m) => m.id ?? m) : Object.keys(manifest.icons ?? manifest));
const retained = Object.keys(prov.retenues);
const refused = Object.keys(prov.refusees ?? {});
const art = fs.readFileSync(path.join(ROOT, 'apps/web/src/lib/premium-art.ts'), 'utf8');

// constante exportée → identifiants qu'elle porte
const consts = [];
for (const m of art.matchAll(/export const (\w+)[^=]*=\s*([\s\S]*?)(?=\n\/\*\*|\nexport |\n$)/g)) {
  const ids = [...m[2].matchAll(/'([a-z0-9]+(?:-[a-z0-9]+)+)'/g)]
    .map((x) => x[1])
    .filter((x) => mIds.has(x) || retained.includes(x) || refused.includes(x));
  if (ids.length) consts.push({ name: m[1], ids });
}
const grep = (word, dirs) => {
  try {
    return execFileSync('grep', ['-rlwE', '--include=*.ts', '--include=*.tsx', '-e', word, ...dirs], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
};
const DIRS = ['apps/web/src', 'apps/bot/src', 'packages/core/src'];
const importers = {};
for (const c of consts) importers[c.name] = grep(c.name, DIRS).filter((f) => !f.endsWith('premium-art.ts'));
// Une constante peut n'être lue que par une fonction exportée du même fichier (ex. trophyHeroIcon) : ses importeurs comptent.
for (const m of art.matchAll(/export function (\w+)[^{]*\{([\s\S]*?)\n\}/g)) {
  for (const c of consts) {
    if (new RegExp(`\\b${c.name}\\b`).test(m[2])) {
      importers[c.name] = [...new Set([...importers[c.name], ...grep(m[1], DIRS).filter((f) => !f.endsWith('premium-art.ts'))])];
    }
  }
}
// Identifiants construits par gabarit dans le cœur (ex. `cadre-${key}`) : usage reconnu seulement si le gabarit existe réellement.
const TEMPLATES = [{ prefix: 'cadre-', file: 'packages/core/src/identity/catalog.ts', pattern: '`cadre-${' }];
for (const t of TEMPLATES) {
  const src = fs.readFileSync(path.join(ROOT, t.file), 'utf8');
  if (!src.includes(t.pattern)) continue;
  for (const c of consts)
    if (c.ids.every((id) => id.startsWith(t.prefix))) importers[c.name] = [...new Set([...importers[c.name], t.file])];
}
// références directes dans le cœur/bot (hors manifeste, hors catalogue central)
const direct = (id) => grep(id, DIRS).filter((f) => !f.endsWith('premium-art.ts'));

const sizes = [32, 48, 64, 96, 128, 256, 512];
const rows = retained.map((id) => {
  const files = sizes.map((s) => path.join(ROOT, `apps/web/public/icons/${id}-${s}.webp`));
  const present = files.filter((f) => fs.existsSync(f)).length;
  const kb = fs.existsSync(files[6]) ? Math.round(fs.statSync(files[6]).size / 1024) : null;
  const holders = consts.filter((c) => c.ids.includes(id)).map((c) => c.name);
  const used = [...new Set(holders.flatMap((h) => importers[h]))];
  const dir = direct(id);
  const q = prov.retenues[id].qualiteAuto ?? {};
  return {
    id,
    variantes: present,
    ko512: kb,
    constantes: holders,
    utiliseePar: used,
    referencesDirectes: dir,
    statut: used.length || dir.length ? 'utilisée' : 'inutilisée',
    qualiteAuto: q.ok === false ? q.issues : [],
  };
});
const out = {
  phase: '13.6.1',
  retenues: retained.length,
  refusees: refused,
  rows,
  constantesSansImporteur: Object.entries(importers)
    .filter(([, v]) => !v.length)
    .map(([k]) => k),
};
const jp = (process.argv.find((a) => a.startsWith('--json=')) ?? '').slice(7);
if (jp) fs.writeFileSync(path.join(ROOT, jp), JSON.stringify(out, null, 2) + '\n');
console.log(
  `retenues ${out.retenues} · refusées ${refused.length} · utilisées ${rows.filter((r) => r.statut === 'utilisée').length} · inutilisées ${rows.filter((r) => r.statut !== 'utilisée').length}`,
);
for (const r of rows.filter((r) => r.statut !== 'utilisée')) console.log('INUTILISÉE', r.id, r.constantes.join(','));
console.log('constantes sans importeur :', out.constantesSansImporteur.join(', ') || '—');
for (const r of rows.filter((r) => r.variantes < 7)) console.log('variantes incomplètes', r.id, r.variantes);
