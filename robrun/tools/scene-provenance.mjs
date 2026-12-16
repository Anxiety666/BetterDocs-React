// Registre de provenance des illustrations servies (phase 13.1). Usage : node scene-provenance.mjs [--check]
// Écrit apps/web/public/scenes/PROVENANCE.json (empreinte SHA-256 de chaque fichier servi + origine). --check : vérifie sans écrire.
// Les images ne sont PAS ré-encodées pour y glisser des métadonnées (cela changerait les pixels et les références visuelles).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DIR = path.resolve(import.meta.dirname, '../apps/web/public/scenes');
const ORIGIN = {
  home: { model: 'black-forest-labs/flux.2-pro', job: 'j013', seed: 3201 },
  strategy: { model: 'bytedance/seedream-5.0-pro', job: 'j019', seed: 3306 },
  login: { model: 'black-forest-labs/flux.2-pro', job: 'j020', seed: 3401 },
  wiki: { model: 'black-forest-labs/flux.2-pro', job: 'phase 12.9.4', seed: null },
  academy: { model: 'black-forest-labs/flux.2-pro', job: 'phase 12.9.4', seed: null },
  live: { model: 'black-forest-labs/flux.2-pro', job: 'phase 12.9.4', seed: null },
  intel: { model: 'black-forest-labs/flux.2-pro', job: 'phase 12.9.4', seed: null },
};
const files = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('.webp'))
  .sort();
const entries = files.map((f) => {
  const name = f.replace(/(-tel)?\.webp$/, '');
  const buf = fs.readFileSync(path.join(DIR, f));
  return {
    file: f,
    scene: name,
    variant: f.endsWith('-tel.webp') ? 'téléphone' : 'ordinateur',
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    bytes: buf.length,
    generatedByAI: true,
    officialGameImage: false,
    ...(ORIGIN[name] ?? { model: 'inconnu' }),
    licence: 'non confirmée : usage privé du site uniquement (docs/LICENCES-ILLUSTRATIONS-12-9-4.md)',
  };
});
const out = {
  note: 'Illustrations générées par IA, jamais des captures officielles de ROB RUN. Registre complet : assets/illustrations/PROVENANCE.md.',
  entries,
};
const target = path.join(DIR, 'PROVENANCE.json');
const text = `${JSON.stringify(out, null, 2)}\n`;
if (process.argv.includes('--check')) {
  const same = fs.existsSync(target) && fs.readFileSync(target, 'utf8') === text;
  console.log(same ? 'PROVENANCE.json à jour.' : 'PROVENANCE.json absent ou périmé : relancer node scene-provenance.mjs');
  process.exit(same ? 0 : 1);
}
fs.writeFileSync(target, text);
console.log(`${entries.length} fichiers inventoriés.`);
