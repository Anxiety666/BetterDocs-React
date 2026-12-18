/**
 * `npm run assets:armes` — vérification HORS LIGNE des familles d'armes (relevé `docs/ressources/armes-metaforge-*.json`) : noms, variantes Mk,
 * statistiques, munitions, accessoires, identifiants, correspondances graphiques. Écrit `docs/VERIFICATION-ARMES-13-4-1.md`. Aucune donnée inventée.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { analyseWeapons, type WeaponCheckRow } from '@robrun/core';

const rows = JSON.parse(readFileSync('docs/ressources/armes-metaforge-2026-12-18.json', 'utf8')) as WeaponCheckRow[];
const slugs = JSON.parse(readFileSync('docs/ressources/slugs-metaforge-2026-12-18.json', 'utf8')) as
  { slug: string }[] | { objets: { slug: string }[] };
const all = new Set((Array.isArray(slugs) ? slugs : slugs.objets).map((x) => x.slug));
const corr = JSON.parse(readFileSync('docs/ressources/correspondance-images-2026-12-18.json', 'utf8')) as {
  lignes: { slug: string; fichierAttendu: string; associationSure: boolean }[];
};
const byCorr = new Map(corr.lignes.map((l) => [l.slug, l]));
const rep = analyseWeapons(
  rows,
  ['assault-rifle-ammo', 'smg-ammo', 'pistol-ammo', 'shotgun-ammo'].filter((s) => all.has(s)),
);

const L: string[] = [];
L.push('# Vérification des familles d’armes — 13.4.1', '');
L.push(
  'Généré par `npm run assets:armes` (hors ligne, relevé MetaForge du 2026-12-18). Les divergences sont **signalées, jamais corrigées par invention**.',
  '',
);
L.push(`- Armes : **${rep.totalWeapons}** · familles : **${rep.familyCount}**`);
L.push(
  `- Séries de variantes : ${Object.entries(rep.shapes)
    .map(([k, v]) => `${k} → ${v.length} famille(s)`)
    .join(' · ')}`,
);
const missingCorr = rows.filter((r) => !byCorr.get(r.slug)?.associationSure);
L.push(
  `- Correspondance graphique : ${rows.length - missingCorr.length}/${rows.length} associations sûres (fichier attendu \`<icône>.webp\`) · **images authentiques : 0/${rows.length}** (droits non établis)`,
);
L.push(`- Accessoires compatibles : **aucun champ dans la source** (non documenté, rien déduit)`, '');
L.push(
  '| Famille | Type | Variantes | Munition (par type) | Identifiants / fichiers attendus | Divergences |',
  '| --- | --- | --- | --- | --- | --- |',
);
for (const f of rep.families)
  L.push(
    `| ${f.family} | ${f.type} | ${f.mkPresent.map((n) => `Mk${n}`).join(', ')} | ${f.ammoSlug ?? 'non documentée'} | ${f.variants.map((v) => `\`${v.slug}\`→\`${v.expectedFile}\``).join('<br>')} | ${f.issues.length ? f.issues.join('<br>') : '—'} |`,
  );
L.push('', '## Statistiques (champs de la source, par variante)', '');
for (const f of rep.families) {
  L.push(
    `**${f.family}** — ` +
      f.variants
        .map(
          (v) =>
            `Mk${v.mk} : dégâts ${v.stats.Damage ?? 'n.d.'}, chargeur ${v.stats.Magazine ?? 'n.d.'}, portée ${v.stats['Full damage range'] ?? 'n.d.'}`,
        )
        .join(' · '),
  );
}
L.push('', '## Points à relire', '');
const grouped = new Map<string, string[]>();
for (const i of rep.issues) grouped.set(i.kind, [...(grouped.get(i.kind) ?? []), `${i.family} (${i.detail})`]);
for (const [k, v] of grouped) L.push(`- **${k}** (${v.length}) : ${v.join(' ; ')}`);
writeFileSync('docs/VERIFICATION-ARMES-13-4-1.md', L.join('\n') + '\n');
writeFileSync('docs/ressources/verification-armes-2026-12-18.json', JSON.stringify(rep, null, 1) + '\n');
process.stdout.write(`${rep.familyCount} familles, ${rep.totalWeapons} armes, ${rep.issues.length} point(s) signalé(s)\n`);
