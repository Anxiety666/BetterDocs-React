/**
 * Calcule (ou met à jour, de façon incrémentale) les vecteurs sémantiques des fiches publiées — phase 13.2.
 * Exécution LOCALE ou CI, jamais dans le service web : le modèle (≈ 0,5 Go de mémoire) n'est pas chargé en production.
 *
 *   npm run wiki:embed             # nécessite DATABASE_URL ; télécharge le modèle une fois (hôtes Hugging Face)
 *
 * Le paquet `@huggingface/transformers` n'est PAS une dépendance du dépôt : installez-le hors dépôt (`npm i --no-save @huggingface/transformers`).
 * Aucune donnée de membre : seules les fiches publiées de l'encyclopédie sont encodées. Aucun coût.
 */
import { syncEmbeddings, type TextEncoder } from '@robrun/core';
import { createPrisma } from '@robrun/db';

const MODEL = 'Xenova/multilingual-e5-small';
const DIM = 384;

async function loadEncoder(): Promise<TextEncoder> {
  const name = '@huggingface/transformers';
  const lib = (await import(name).catch(() => null)) as {
    pipeline: (task: string, model: string, o?: object) => Promise<(t: string[], o: object) => Promise<{ tolist(): number[][] }>>;
  } | null;
  if (!lib) throw new Error('Paquet @huggingface/transformers absent : `npm i --no-save @huggingface/transformers` puis relancez.');
  const extractor = await lib.pipeline('feature-extraction', MODEL, { dtype: 'q8' });
  return {
    model: MODEL,
    dim: DIM,
    async encode(texts, kind) {
      const out = await extractor(
        texts.map((t) => `${kind}: ${t}`),
        { pooling: 'mean', normalize: true },
      );
      return out.tolist();
    },
  };
}

const prisma = createPrisma(process.env.DATABASE_URL ?? '');
try {
  const report = await syncEmbeddings(prisma, await loadEncoder());
  console.log(JSON.stringify(report));
} finally {
  await prisma.$disconnect();
}
