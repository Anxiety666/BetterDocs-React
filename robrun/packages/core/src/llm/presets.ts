/**
 * Fournisseurs connus (phase 13.2.1). Les URL sont celles des API compatibles « chat completions » ; les prix et quotas viennent de
 * docs/ETUDE-LLM-13-2-1.md (documentation officielle lue le 17/12/2026). `verified` = prix lu sur la page officielle ; l'URL de l'API doit
 * être vérifiée avant le premier appel réel (aucun appel n'a été fait). Les clés se lisent dans l'environnement du serveur :
 * LLM_<ID>_API_KEY (et LLM_CLOUDFLARE_ACCOUNT_ID pour Cloudflare).
 */
export interface LlmPreset {
  id: string;
  label: string;
  /** Facturé au-delà de zéro (palier gratuit inexistant ou interdit pour notre usage). */
  paid: boolean;
  baseUrl: (env: Record<string, string | undefined>) => string | null;
  host: string;
  defaultModel: string;
  priceInPerM: number;
  priceOutPerM: number;
  /** Quotas gratuits documentés (par jour), si la page officielle les donne. */
  freeDailyRequests?: number;
  note: string;
}

export const LLM_PRESETS: Record<string, LlmPreset> = {
  simulated: {
    id: 'simulated',
    label: 'Fournisseur simulé (développement)',
    paid: false,
    host: '',
    baseUrl: () => null,
    defaultModel: 'simule-1',
    priceInPerM: 0,
    priceOutPerM: 0,
    freeDailyRequests: 1000,
    note: 'Aucun réseau : réponses factices pour tester la chaîne. Ne mesure aucune intelligence réelle.',
  },
  cloudflare: {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI',
    paid: false,
    host: 'api.cloudflare.com',
    baseUrl: (env) => {
      const a = env.LLM_CLOUDFLARE_ACCOUNT_ID;
      return a && /^[a-f0-9]{32}$/i.test(a) ? `https://api.cloudflare.com/client/v4/accounts/${a}/ai/v1` : null;
    },
    defaultModel: '@cf/meta/llama-3.1-8b-instruct-fp8-fast',
    priceInPerM: 0.045,
    priceOutPerM: 0.384,
    freeDailyRequests: 500,
    note: '10 000 neurons gratuits par jour (≈ 500 questions) ; pas de rétention ni d’entraînement (page data-usage). Au-delà : plan payant Workers.',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    paid: false,
    host: 'api.groq.com',
    baseUrl: () => 'https://api.groq.com/openai/v1',
    defaultModel: 'openai/gpt-oss-20b',
    priceInPerM: 0.17,
    priceOutPerM: 0.36,
    freeDailyRequests: 100,
    note: 'Palier gratuit : 10 req/min, 100 req/jour, 200 000 tokens/jour ; pas de conservation des données par défaut.',
  },
  pollinations: {
    id: 'pollinations',
    label: 'Pollinations (texte)',
    paid: true,
    host: 'gen.pollinations.ai',
    baseUrl: () => 'https://gen.pollinations.ai/v1',
    defaultModel: 'openai/gpt-oss-20b',
    priceInPerM: 0.03,
    priceOutPerM: 0.14,
    note: 'Consomme du solde ; confidentialité non vérifiée (pages illisibles).',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    paid: true,
    host: 'generativelanguage.googleapis.com',
    baseUrl: () => 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash-lite',
    priceInPerM: 0.1,
    priceOutPerM: 0.4,
    note: 'Palier gratuit réutilise les données et est interdit aux utilisateurs de l’EEE/Suisse/UK : palier PAYANT seulement.',
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral AI',
    paid: true,
    host: 'api.mistral.ai',
    baseUrl: () => 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    priceInPerM: 0.15,
    priceOutPerM: 0.6,
    note: 'Mode gratuit : aucun usage de l’API (requêtes refusées en HTTP 402) ; paiement à l’usage prépayé requis. Prix indicatif ; politique de données à confirmer.',
  },
  cerebras: {
    id: 'cerebras',
    label: 'Cerebras',
    paid: true,
    host: 'api.cerebras.ai',
    baseUrl: () => 'https://api.cerebras.ai/v1',
    defaultModel: 'gpt-oss-120b',
    priceInPerM: 0.35,
    priceOutPerM: 0.75,
    note: 'Pas de palier gratuit durable (5 $ d’essai, 30 jours) ; prix à confirmer.',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    paid: true,
    host: 'openrouter.ai',
    baseUrl: () => 'https://openrouter.ai/api/v1',
    defaultModel: '',
    priceInPerM: 0,
    priceOutPerM: 0,
    note: 'Modèles « :free » limités à 50 req/jour ; journalisation selon le fournisseur amont : choisir le modèle et la politique explicitement.',
  },
};
