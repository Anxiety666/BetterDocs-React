import { LLM_PRESETS } from './presets';
import { createOpenAiCompatibleProvider } from './providers/openai-compatible';
import { createSimulatedProvider } from './providers/simulated';
import type { LlmProvider } from './types';

/**
 * Lecture de l'environnement SERVEUR uniquement. Variables :
 *  LLM_ENABLED=on                 interrupteur général (absent = aucun appel, quoi que dise la base)
 *  LLM_<ID>_API_KEY               clé d'un fournisseur (ID en majuscules : CLOUDFLARE, GROQ…) ; jamais stockée en base ni affichée
 *  LLM_CLOUDFLARE_ACCOUNT_ID      identifiant de compte Cloudflare
 *  LLM_SIMULATED=on               fournisseur simulé (développement/tests ; refusé en production)
 */
export interface LlmEnv {
  envAllowed: boolean;
  providers: Map<string, LlmProvider>;
  /** Fournisseurs dont une clé est configurée (aucune valeur) — pour l'administration. */
  keyPresent: Record<string, boolean>;
}

export function buildLlmFromEnv(env: Record<string, string | undefined>, fetchImpl?: typeof fetch): LlmEnv {
  const providers = new Map<string, LlmProvider>();
  const keyPresent: Record<string, boolean> = {};
  for (const [id, preset] of Object.entries(LLM_PRESETS)) {
    if (id === 'simulated') continue;
    const key = env[`LLM_${id.toUpperCase()}_API_KEY`]?.trim();
    keyPresent[id] = Boolean(key);
    const baseUrl = preset.baseUrl(env);
    if (!key || key.length < 8 || key.length > 400 || !baseUrl) continue;
    try {
      providers.set(id, createOpenAiCompatibleProvider({ preset, baseUrl, apiKey: key, fetchImpl }));
    } catch {
      /* hôte refusé : le fournisseur reste indisponible */
    }
  }
  if (env.LLM_SIMULATED === 'on' && env.NODE_ENV !== 'production') {
    providers.set('simulated', createSimulatedProvider());
  }
  return { envAllowed: env.LLM_ENABLED === 'on', providers, keyPresent };
}
