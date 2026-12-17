import { LLM_PRESETS } from './presets';
import type { LlmMode, LlmSettingsData } from './types';

/** Usages du modèle de langage, du plus fréquent au plus coûteux. */
export type LlmRoute = 'rescue' | 'followup' | 'synthesis' | 'comparison';

export interface ModeInfo {
  id: LlmMode;
  label: string;
  summary: string;
  routes: readonly LlmRoute[];
}
export const LLM_MODES: Record<LlmMode, ModeInfo> = {
  sans_ia: {
    id: 'sans_ia',
    label: 'Sans IA externe',
    summary: 'Aucune donnée ne quitte le serveur : moteur à règles, recherche documentaire et calculateurs seulement.',
    routes: [],
  },
  economique: {
    id: 'economique',
    label: 'Économique',
    summary: 'Modèle gratuit seulement, réponses courtes, uniquement quand le moteur à règles n’a pas de réponse fiable.',
    routes: ['rescue'],
  },
  equilibre: {
    id: 'equilibre',
    label: 'Équilibré',
    summary: 'Rattrapage des questions sans réponse et questions de suivi qui dépendent du contexte.',
    routes: ['rescue', 'followup'],
  },
  qualite: {
    id: 'qualite',
    label: 'Qualité maximale',
    summary: 'Ajoute la synthèse multi-fiches et les comparaisons rédigées, dans la limite des plafonds.',
    routes: ['rescue', 'followup', 'synthesis', 'comparison'],
  },
};

/**
 * Réglages EFFECTIFS selon le mode. Un mode ne peut que RESTREINDRE ou utiliser davantage de ce qui est déjà autorisé : il n'accorde
 * jamais un fournisseur payant, ne relève aucun plafond et ne réactive rien qui soit désactivé.
 */
export function effectiveSettings(cfg: LlmSettingsData): LlmSettingsData {
  switch (cfg.mode) {
    case 'sans_ia':
      return { ...cfg, enabled: false };
    case 'economique':
      return {
        ...cfg,
        order: cfg.order.filter((id) => LLM_PRESETS[id]?.paid === false),
        maxOutputTokens: Math.min(cfg.maxOutputTokens, 300),
        perUserPerDay: Math.min(cfg.perUserPerDay, 15),
        sendPreferences: false,
      };
    case 'equilibre':
    case 'qualite':
      return cfg;
  }
}

export const routeAllowed = (cfg: LlmSettingsData, route: LlmRoute): boolean => cfg.enabled && LLM_MODES[cfg.mode].routes.includes(route);
