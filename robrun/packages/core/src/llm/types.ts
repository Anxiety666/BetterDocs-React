/**
 * Couche « modèle de langage » indépendante des fournisseurs (phase 13.2.1).
 * Rien ici n'appelle un service : un fournisseur est une interface ; les tests utilisent un fournisseur SIMULÉ. Les clés d'API ne vivent que dans
 * l'environnement du serveur et ne transitent jamais par ces types (ni base, ni interface, ni journaux).
 */
export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
export interface LlmRequest {
  messages: LlmMessage[];
  maxTokens: number;
  temperature?: number;
  /** Demande une sortie JSON (si le fournisseur la gère). */
  json?: boolean;
  signal?: AbortSignal;
}
export interface LlmCompletion {
  text: string;
  tokensIn: number;
  tokensOut: number;
  model: string;
}
export type LlmErrorKind = 'rate_limited' | 'auth' | 'server' | 'timeout' | 'bad_request' | 'network';
export class LlmProviderError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    message = kind,
  ) {
    super(message);
    this.name = 'LlmProviderError';
  }
}
export interface LlmProvider {
  readonly id: string;
  readonly label: string;
  /** Un fournisseur « payant » ne peut être appelé que si l'administrateur l'autorise ET fixe un plafond de dépense. */
  readonly paid: boolean;
  /** Vrai pour le fournisseur de test : ses réponses ne sont JAMAIS une mesure d'intelligence réelle. */
  readonly simulated: boolean;
  complete(model: string, req: LlmRequest): Promise<LlmCompletion>;
}

/** Réglages d'un fournisseur (aucune clé). Les plafonds à 0 signifient « aucun appel ». */
export interface LlmProviderSettings {
  enabled: boolean;
  model: string;
  /** Autorise les appels facturés. Faux par défaut. */
  allowPaid: boolean;
  dailyRequests: number;
  monthlyRequests: number;
  dailyTokens: number;
  monthlyTokens: number;
  /** Plafond mensuel de dépense estimée (millionièmes de dollar). 0 = aucune dépense autorisée. */
  monthlyBudgetMicros: number;
  /** Grille déclarée (dollars par million de tokens) pour ESTIMER le coût. */
  priceInPerM: number;
  priceOutPerM: number;
  timeoutMs: number;
}
export type LlmMode = 'economique' | 'equilibre' | 'qualite' | 'sans_ia';
export interface LlmSettingsData {
  enabled: boolean;
  /** Mode de fonctionnement choisi par l'administrateur ; respecte toujours les autorisations et plafonds ci-dessous. */
  mode: LlmMode;
  /** Ordre de repli (identifiants de fournisseurs). */
  order: string[];
  providers: Record<string, LlmProviderSettings>;
  perUserPerMinute: number;
  perUserPerDay: number;
  /** Plafond mensuel global de dépense estimée (millionièmes de dollar), tous fournisseurs confondus. */
  globalMonthlyBudgetMicros: number;
  cacheTtlSeconds: number;
  cacheSize: number;
  maxInputChars: number;
  maxOutputTokens: number;
  /** Envoyer au fournisseur les préférences de jeu du membre (budget, niveau…) : faux par défaut, jamais d'identité. */
  sendPreferences: boolean;
}

export type LlmRefusal =
  'disabled' | 'no_provider' | 'too_long' | 'user_limit' | 'quota' | 'budget' | 'circuit' | 'stopped' | 'timeout' | 'error';

export type LlmOutcome =
  | {
      ok: true;
      text: string;
      providerId: string;
      model: string;
      simulated: boolean;
      cached: boolean;
      tokensIn: number;
      tokensOut: number;
      costMicros: number;
      /** Fournisseurs essayés avant celui-ci (repli). */
      fellBackFrom: string[];
    }
  | { ok: false; reason: LlmRefusal; detail?: string };
