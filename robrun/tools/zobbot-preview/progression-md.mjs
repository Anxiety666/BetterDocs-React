#!/usr/bin/env node
// Transcrit en Markdown les réponses RÉELLES des commandes de progression (reports/zobbot/progression-messages.json) → docs/APERCU-DISCORD-13-3-1.md.
//   node zobbot-preview/progression-md.mjs   (depuis tools/, après le test phase1331-discord-preview avec ZOBBOT_PREVIEW_DUMP=1)
import fs from 'node:fs';
import path from 'node:path';

const msgs = JSON.parse(fs.readFileSync(path.resolve('reports/zobbot/progression-messages.json'), 'utf8'));
const out = [
  '# Aperçu des embeds Discord — progression (phase 13.3.1)',
  '',
  'Réponses **réelles** des gestionnaires du bot (faux Discord, membres FICTIFS, base de test), jamais envoyées à Discord. Régénération : `ZOBBOT_PREVIEW_DUMP=1 npx vitest run apps/web/test/phase1331-discord-preview` puis `node zobbot-preview/render.mjs` et `node zobbot-preview/progression-md.mjs` (depuis `tools/`).',
  '',
  'Planches : `docs/captures-zobbot/groupe-progression-ordinateur.png` et `groupe-progression-telephone.png`.',
  '',
  'Points de la 13.3.1 : hiérarchie (titre, niveau, barre, trophées récents), « Prochaines récompenses » sans pourcentage nul ni titre lointain, pied **sans mention financière** (`PROGRESSION · mise à jour par le site`), boutons du site vers la bonne vue, `/profil` enrichi d’une fiche de progression (seul le pied financier d’origine reste sur l’embed financier).',
  '',
];
for (const m of msgs) {
  out.push(`## ${m.label}`, '');
  for (const e of m.body.embeds) {
    out.push(`> **${e.title ?? ''}**`);
    if (e.description) for (const l of e.description.split('\n')) out.push(`> ${l}`);
    for (const f of e.fields ?? []) out.push(`>`, `> **${f.name}**`, ...f.value.split('\n').map((l) => `> ${l}`));
    if (e.footer?.text) out.push('>', `> _${e.footer.text}_`);
    out.push('');
  }
  const btns = m.body.components.flatMap((r) => r.components ?? []).map((b) => `[${b.label}]`);
  if (btns.length) out.push(`Boutons : ${btns.join(' ')}`, '');
}
fs.writeFileSync(path.resolve('../docs/APERCU-DISCORD-13-3-1.md'), out.join('\n'));
console.log('écrit docs/APERCU-DISCORD-13-3-1.md');
