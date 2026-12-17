/**
 * Encodeur sémantique PARTAGÉ par processus (site ET bot : un seul processus enfant par processus parent, jamais un par requête).
 * Désactivé par défaut en production (ASSISTANT_SEMANTIC=on pour l'activer) ; toute indisponibilité = repli silencieux sur le moteur à règles.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createManagedEncoder, semanticConfigFromEnv, type ManagedEncoder, type SemanticStats } from '../knowledge/semantic';

interface Holder {
  encoder: ManagedEncoder | null;
  ready: boolean;
}
const g = globalThis as unknown as { __robrunSemantic?: Holder };

function candidatePaths(env: NodeJS.ProcessEnv): string[] {
  const rel = 'packages/core/src/knowledge/semantic-worker.mjs';
  return [env.ASSISTANT_SEMANTIC_WORKER ?? '', resolve(rel), resolve('../..', rel), resolve('..', rel)].filter(Boolean);
}

export async function getSharedSemanticEncoder(env: NodeJS.ProcessEnv = process.env): Promise<ManagedEncoder | null> {
  const h = (g.__robrunSemantic ??= { encoder: null, ready: false });
  if (h.ready) return h.encoder;
  h.ready = true;
  const cfg = semanticConfigFromEnv(env);
  if (!cfg.enabled) return null;
  const workerPath = candidatePaths(env).find((p) => existsSync(p));
  if (!workerPath) return null;
  try {
    const { createWorkerLoader } = await import('../knowledge/semantic-process');
    h.encoder = createManagedEncoder(cfg, { loader: createWorkerLoader({ workerPath, model: cfg.model, maxOldSpaceMb: 1024 }) });
  } catch {
    h.encoder = null;
  }
  return h.encoder;
}

/** État pour le centre d'administration (aucune donnée de membre). */
export function sharedSemanticStatus(env: NodeJS.ProcessEnv = process.env): {
  enabled: boolean;
  model: string;
  stats: SemanticStats | null;
} {
  const cfg = semanticConfigFromEnv(env);
  return { enabled: cfg.enabled, model: cfg.model, stats: g.__robrunSemantic?.encoder?.stats() ?? null };
}

export async function shutdownSharedSemanticEncoder(): Promise<void> {
  const h = g.__robrunSemantic;
  if (h?.encoder) await h.encoder.shutdown();
  g.__robrunSemantic = undefined;
}
