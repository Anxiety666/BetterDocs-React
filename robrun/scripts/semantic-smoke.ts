/* Essai réel du moteur sémantique géré (dev) : charge le modèle dans un processus enfant, mesure la mémoire TOTALE (site + enfant), décharge.
   Usage : node node_modules/tsx/dist/cli.mjs scripts/semantic-smoke.ts */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createManagedEncoder, semanticConfigFromEnv } from '@robrun/core';
import { createWorkerLoader } from '@robrun/core/src/knowledge/semantic-process';

const rssOfChildren = (): number => {
  try {
    const out = execFileSync('ps', ['-o', 'rss=', '--ppid', String(process.pid)]).toString();
    return Math.round(out.split('\n').reduce((a, l) => a + (Number(l.trim()) || 0), 0) / 1024);
  } catch {
    return 0;
  }
};
const mem = () => ({ parentMb: Math.round(process.memoryUsage().rss / 1e6), childMb: rssOfChildren() });

async function main() {
  const cfg = { ...semanticConfigFromEnv({ ASSISTANT_SEMANTIC: 'on', ASSISTANT_SEMANTIC_IDLE_SECONDS: '5' }) };
  const workerPath = resolve('packages/core/src/knowledge/semantic-worker.mjs');
  const enc = createManagedEncoder(cfg, { loader: createWorkerLoader({ workerPath, model: cfg.model }) });
  console.log('avant', mem(), enc.stats().state);
  const t = Date.now();
  const [v] = await enc.encode(['comment écouler mes gains illégaux ?'], 'query').catch((e) => {
    console.log(enc.stats().lastError, e);
    return [undefined];
  });
  console.log('1re requête (chargement inclus)', Date.now() - t, 'ms ; dim', v?.length, mem(), enc.stats().state);
  const t2 = Date.now();
  await enc.encode(['comment écouler mes gains illégaux ?'], 'query');
  console.log('même question (cache)', Date.now() - t2, 'ms', enc.stats().cacheHits, 'hit');
  const t3 = Date.now();
  await Promise.all(['où trouver une arme', 'comment hacker', 'que faire en prison', 'quel véhicule'].map((q) => enc.encode([q], 'query')));
  console.log('4 requêtes simultanées', Date.now() - t3, 'ms', mem());
  await new Promise((r) => setTimeout(r, 7000));
  console.log('après 7 s d’inactivité (délai 5 s)', mem(), enc.stats().state);
  await enc.shutdown();
}
void main();
