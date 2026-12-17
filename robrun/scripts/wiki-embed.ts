/**
 * Calcule (ou met à jour, de façon incrémentale) les vecteurs sémantiques des fiches publiées — phase 13.2.
 * Exécution LOCALE ou CI, jamais dans le service web : le modèle (≈ 0,5 Go de mémoire) tourne dans un processus enfant arrêté à la fin.
 *
 *   npm run wiki:embed             # nécessite DATABASE_URL ; télécharge le modèle une fois (hôtes Hugging Face)
 *
 * Le paquet `@huggingface/transformers` n'est PAS une dépendance du dépôt : installez-le hors dépôt (`npm i --no-save @huggingface/transformers`).
 * Aucune donnée de membre : seules les fiches publiées de l'encyclopédie sont encodées. Aucun coût.
 */
import { resolve } from 'node:path';
import { createManagedEncoder, semanticConfigFromEnv, syncEmbeddings } from '@robrun/core';
import { createWorkerLoader } from '@robrun/core/src/knowledge/semantic-process';
import { createPrisma } from '@robrun/db';

async function main() {
  const cfg = { ...semanticConfigFromEnv({ ASSISTANT_SEMANTIC: 'on' }), timeoutMs: 120_000 };
  const workerPath = resolve(process.env.ASSISTANT_SEMANTIC_WORKER ?? 'packages/core/src/knowledge/semantic-worker.mjs');
  const encoder = createManagedEncoder(cfg, { loader: createWorkerLoader({ workerPath, model: cfg.model, maxOldSpaceMb: 1024 }) });
  const prisma = createPrisma(process.env.DATABASE_URL ?? '');
  try {
    console.log(JSON.stringify(await syncEmbeddings(prisma, encoder, { batchSize: 8 })));
  } finally {
    await encoder.shutdown();
    await prisma.$disconnect();
  }
}
void main();
