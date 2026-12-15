// Contrôle local : chaque gestionnaire d'API (apps/web/src/server/handlers) appelle guardApi() — sauf les routes volontairement publiques.
// Complète Semgrep (un motif « fonction sans appel à guardApi » n'est pas exprimable). Usage : node check-guards.mjs
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(import.meta.dirname, '../apps/web/src/server/handlers');
const PUBLIC_FILES = new Set(['auth.ts', 'health.ts']); // connexion/déconnexion/rappel OAuth et /api/health : publics par conception
// Public par conception (logo de la page de connexion : image raster validée, limitation de débit par IP, en-têtes restrictifs).
const PUBLIC_HANDLERS = new Set(['settings.ts: handleGetLogo']);
const missing = [];
let total = 0;
for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith('.ts'))) {
  if (PUBLIC_FILES.has(f)) continue;
  const src = fs.readFileSync(path.join(DIR, f), 'utf8');
  const parts = src.split(/^export (?:async )?function (handle\w+)/m);
  for (let i = 1; i < parts.length; i += 2) {
    total += 1;
    const body = parts[i + 1] ?? '';
    if (!/guardApi\(|guardRoute\(/.test(body) && !PUBLIC_HANDLERS.has(`${f}: ${parts[i]}`)) missing.push(`${f}: ${parts[i]}`);
  }
}
console.log(`${total} gestionnaires examinés (hors ${[...PUBLIC_FILES].join(', ')}), ${missing.length} sans guardApi apparent`);
for (const m of missing) console.log(' -', m);
process.exit(missing.length ? 1 : 0);
