import 'server-only';
import {
  buildLlmFromEnv,
  createLlmGateway,
  createPrismaUsageStore,
  loadLlmSettings,
  rateLimit,
  type LlmEnv,
  type LlmGateway,
} from '@robrun/core';
import type { Deps } from './deps';

/**
 * Passerelle LLM du site (phase 13.2.1). Singleton de processus : le disjoncteur et l'interrupteur d'arrêt général y vivent.
 * Les clés ne viennent QUE de l'environnement serveur ; sans `LLM_ENABLED=on` aucun appel n'est possible, quoi que dise la base.
 */
export interface WebLlm {
  gateway: LlmGateway;
  env: LlmEnv;
  settings: () => ReturnType<typeof loadLlmSettings>;
}

const g = globalThis as unknown as { __robrunLlm?: WebLlm; __robrunLlmOverride?: WebLlm | null };

export function getWebLlm(deps: Deps): WebLlm {
  if (g.__robrunLlmOverride !== undefined && g.__robrunLlmOverride !== null) return g.__robrunLlmOverride;
  if (!g.__robrunLlm) {
    const env = buildLlmFromEnv(process.env);
    const settings = () => loadLlmSettings(deps.prisma);
    const gateway = createLlmGateway({
      settings,
      providers: env.providers,
      store: createPrismaUsageStore(deps.prisma),
      envAllowed: env.envAllowed,
      // Limiteur PARTAGÉ (PostgreSQL, fenêtre glissante) : correct avec plusieurs instances web ; repli local seulement si la base est en panne.
      userLimiter: async (key, limit, windowMs) =>
        (await rateLimit({ prisma: deps.prisma, now: () => new Date() }, key, limit, windowMs)).allowed,
    });
    g.__robrunLlm = { gateway, env, settings };
  }
  return g.__robrunLlm;
}

/** Tests uniquement. */
export function setWebLlmForTests(v: WebLlm | null): void {
  g.__robrunLlmOverride = v;
  if (v === null) delete g.__robrunLlm;
}
