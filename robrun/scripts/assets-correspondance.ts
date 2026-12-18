/**
 * `npm run assets:correspondance` — prépare, HORS LIGNE, la correspondance objet ↔ fichier d'image attendu dans l'import
 * (`assets:import` associe par identifiant : `<clé d'icône>.webp`). Ne télécharge rien, ne publie rien, n'écrit aucune base.
 * Entrée : docs/ressources/slugs-metaforge-<date>.json. Sortie : docs/ressources/correspondance-images-<date>.json
 * (+ docs/CORRESPONDANCE-IMAGES-13-4-1.md). Droits : tous « non établis » tant qu'aucune autorisation écrite n'existe.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseVariant } from '@robrun/core';

interface Obj {
  slug: string;
  icon: string;
  name: string;
  category: string;
}
const date = process.argv.find((a) => a.startsWith('--date='))?.slice(7) ?? '2026-12-18';
const src = JSON.parse(readFileSync(`docs/ressources/slugs-metaforge-${date}.json`, 'utf8')) as { objets: Obj[] };

const byIcon = new Map<string, string[]>();
for (const o of src.objets) byIcon.set(o.icon, [...(byIcon.get(o.icon) ?? []), o.slug]);

const lignes = src.objets.map((o) => {
  const v = parseVariant(o.name);
  const partage = (byIcon.get(o.icon) ?? []).length > 1;
  return {
    slug: o.slug,
    nom: o.name,
    categorie: o.category,
    famille: v.family,
    rang: v.rank,
    fichierAttendu: `${o.icon}.webp`,
    /** Un identifiant d'icône partagé par plusieurs objets ne doit jamais être importé sans tranchage humain. */
    associationSure: !partage,
    droits: 'NON_ETABLIS',
    statut: 'NON_TELECHARGE',
  };
});

const sures = lignes.filter((l) => l.associationSure).length;
const familles = new Set(lignes.flatMap((l) => (l.famille ? [l.famille] : [])));
const doublonsFichier = [...byIcon.entries()].filter(([, s]) => s.length > 1);
writeFileSync(
  `docs/ressources/correspondance-images-${date}.json`,
  JSON.stringify({ releve: date, total: lignes.length, lignes }, null, 1),
);
writeFileSync(
  'docs/CORRESPONDANCE-IMAGES-13-4-1.md',
  `# Correspondance objets ↔ images (13.4.1)

Relevé du ${date} : **${lignes.length} objets**, ${sures} associations sûres par identifiant d'icône, ${lignes.length - sures} à trancher à la main (identifiant partagé), ${familles.size} familles de variantes Mk.
**Aucune image n'a été téléchargée** : les droits sont non établis. Fichier attendu par l'import : \`<clé d'icône>.webp\` (voir \`npm run assets:import -- --apercu\`).

${doublonsFichier.map(([i, s]) => `- Identifiant partagé \`${i}\` : ${s.join(', ')}`).join('\n') || '- Aucun identifiant partagé.'}

Détail objet par objet : \`docs/ressources/correspondance-images-${date}.json\`.
`,
);
process.stdout.write(
  `${lignes.length} objets · ${sures} sûrs · ${familles.size} familles · ${doublonsFichier.length} identifiant(s) partagé(s)\n`,
);
