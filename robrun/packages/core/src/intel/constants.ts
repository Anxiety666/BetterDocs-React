/**
 * Renseignements sur le jeu (phase 10). Sources publiques UNIQUEMENT : l'API publique de MetaForge (https://metaforge.app/api-access)
 * et l'API Web publique de Steam. Aucun scraping, aucune API privée, aucune interaction avec le client du jeu.
 */
export const STEAM_APP_ID = '4262460';

/** Seuls hôtes joignables (comparaison exacte). Toute autre destination est refusée avant tout appel réseau. */
export const ALLOWED_HOSTS = ['metaforge.app', 'api.steampowered.com'] as const;
export type Provider = 'metaforge' | 'steam';
export const PROVIDER_LABELS: Record<Provider, string> = { metaforge: 'MetaForge', steam: 'Steam' };
export const PROVIDER_HOST: Record<Provider, (typeof ALLOWED_HOSTS)[number]> = {
  metaforge: 'metaforge.app',
  steam: 'api.steampowered.com',
};
/** Conditions d'utilisation de MetaForge : mention de la source avec lien vers metaforge.app. */
export const SOURCE_LINKS: Record<Provider, string> = {
  metaforge: 'https://metaforge.app/rob-run',
  steam: 'https://store.steampowered.com/app/4262460',
};

/** MetaForge (offre gratuite) : 20 requêtes par minute ; on s'impose 12 pour garder de la marge (site + bot, toutes instances). */
export const BUDGET = { metaforge: { limit: 12, windowMs: 60_000 }, steam: { limit: 30, windowMs: 60_000 } } as const;

export const HTTP = { timeoutMs: 8_000, maxBytes: 2_000_000, userAgent: 'ROBRUN-Intel/1.0 (outil communautaire de clan)' } as const;

const MIN = 60_000;
/** Durées de fraîcheur (TTL) et d'obsolescence (au-delà, la donnée est présentée comme périmée). */
export const TTL = {
  serversPage1: 3 * MIN,
  serversPage: 15 * MIN,
  catalog: 6 * 60 * MIN,
  steamPlayers: 5 * MIN,
  steamNews: 30 * MIN,
} as const;
/** Au-delà de ce délai sans actualisation réussie, la donnée est « périmée » (affichée comme telle). */
export const STALE_FACTOR = 3;

export const SAMPLE_BUCKET_MS = 10 * MIN;
export const INTEL_RETENTION = { samplesDays: 90, closedServersDays: 45, cacheDays: 3 } as const;

export const REGION_RE = /^[a-z]{2,8}$/;
export const SERVER_TYPE_RE = /^[a-z][a-z-]{1,23}$/;
export const MAX_PAGES = 60;

export type IntelError = 'rate_limited' | 'unavailable' | 'timeout' | 'invalid' | 'forbidden_host' | 'budget' | 'unknown';
export const INTEL_ERROR_LABELS: Record<IntelError, string> = {
  rate_limited: 'Le fournisseur limite temporairement les requêtes',
  unavailable: 'Le fournisseur est indisponible',
  timeout: 'Le fournisseur ne répond pas à temps',
  invalid: 'Réponse inattendue du fournisseur (ignorée)',
  forbidden_host: 'Destination non autorisée',
  budget: 'Quota de requêtes atteint : nouvelle tentative plus tard',
  unknown: 'Erreur inattendue',
};
