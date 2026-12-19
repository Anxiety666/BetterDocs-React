/* eslint-disable no-console */
import { writeFileSync } from 'node:fs';
import { KIND_LABEL, KIND_USE, OWN_COSMETICS, auditCosmetics, auditTitles, conditionText } from '@robrun/core/src/identity/all';
import { TITLES } from '@robrun/core/src/progression/catalog';

/** Génère docs/AUDIT-COSMETIQUES-13-5-1.md : inventaire, condition, rareté, utilité, anomalies. Aucune base, aucune écriture hors du document. */
const findings = [...auditCosmetics(), ...auditTitles()];
const lines: string[] = [
  '# Audit du catalogue cosmétique (phase 13.5.1)',
  '',
  `Généré par \`npx tsx scripts/identity-audit.ts\`. ${OWN_COSMETICS.length} cosmétiques propres à l’identité + ${TITLES.length} titres.`,
  '',
  '## Utilité par catégorie',
  '',
  ...Object.entries(KIND_USE).map(([k, v]) => `- **${KIND_LABEL[k as keyof typeof KIND_LABEL]}** : ${v}`),
  '',
  '## Inventaire',
  '',
  '| Élément | Catégorie | Rareté | Condition | Secret |',
  '| --- | --- | --- | --- | --- |',
  ...OWN_COSMETICS.map(
    (d) =>
      `| ${d.label} (\`${d.id}\`) | ${KIND_LABEL[d.kind]} | ${d.rarity} | ${d.secret ? '(masquée tant que verrouillé)' : conditionText(d.condition)} | ${d.secret ? 'oui' : 'non'} |`,
  ),
  '',
  '## Anomalies',
  '',
  findings.length
    ? findings.map((f) => `- [${f.severity}] \`${f.id}\` : ${f.message}`).join('\n')
    : 'Aucune anomalie : toutes les récompenses sont atteignables avec le contenu actuel, aucune n’est redondante, la rareté suit la difficulté, les secrets dépendent de trophées secrets.',
  '',
];
writeFileSync(new URL('../docs/AUDIT-COSMETIQUES-13-5-1.md', import.meta.url), lines.join('\n'));
console.log(`audit : ${findings.length} anomalie(s), document écrit.`);
