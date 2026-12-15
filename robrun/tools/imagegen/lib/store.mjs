// Stockage persistant de la file et de l'historique (fichiers JSON dans assets/illustrations/imagegen/, versionnés sans secret).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../../..');
export const DIR = path.join(ROOT, 'assets/illustrations/imagegen');
export const ORIGINALS = path.join(ROOT, 'assets/illustrations/originaux');
export const ALTERNATIVES = path.join(ORIGINALS, 'alternatives');
const QUEUE = path.join(DIR, 'queue.json');
const HISTORY = path.join(DIR, 'history.jsonl');

fs.mkdirSync(DIR, { recursive: true });

/** Écriture atomique : un plantage en cours d'écriture ne corrompt jamais la file. */
export function loadQueue() {
  if (!fs.existsSync(QUEUE)) return { version: 1, jobs: [] };
  return JSON.parse(fs.readFileSync(QUEUE, 'utf8'));
}
export function saveQueue(q) {
  const tmp = `${QUEUE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(q, null, 2)}\n`);
  fs.renameSync(tmp, QUEUE);
}
/** Historique en ajout seul. Jamais de clé ni d'en-tête : seulement prompt, modèle, résultat. */
export function log(event) {
  fs.appendFileSync(HISTORY, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
}
export function readHistory() {
  return fs.existsSync(HISTORY)
    ? fs
        .readFileSync(HISTORY, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];
}
