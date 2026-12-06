export type CheckStatus = 'ok' | 'warn' | 'fail' | 'skip';
export type CheckGroup = 'Configuration' | 'Base de données' | 'Discord' | 'Site web';

export interface CheckResult {
  group: CheckGroup;
  /** Libellé court, compréhensible sans connaissance technique. */
  title: string;
  status: CheckStatus;
  /** Constat (jamais de secret, jamais de message d'erreur brut d'une bibliothèque). */
  detail: string;
  /** Que faire, en une ou deux phrases, avec le chemin exact dans le portail ou la commande à lancer. */
  hint?: string;
}

/** Accès minimal à la base pour le diagnostic (implémenté avec Prisma ; remplaçable dans les tests). */
export interface DoctorDb {
  ping(): Promise<void>;
  existingTables(): Promise<string[]>;
  hasAuditTrigger(): Promise<boolean>;
  counts(): Promise<{ roles: number; users: number; lastVerifiedAt: Date | null }>;
  /** État de l'enregistrement des commandes Discord (phase 4) ; absent = non vérifié. */
  commandRegistration?(): Promise<{ status: string; registeredAt: Date | null; commandCount: number; lastError: string | null } | null>;
}

export interface DoctorOptions {
  env: Record<string, string | undefined>;
  /** `fetch` injectable (tests). Par défaut : `fetch` global. */
  fetch?: typeof fetch;
  /** Base de données, ou `null` si la connexion n'a pas pu être préparée. */
  db?: DoctorDb | null;
  /** URL du site à sonder ; par défaut, l'origine de DISCORD_REDIRECT_URI. */
  webUrl?: string;
  nodeVersion?: string;
  /** Ne pas interroger Discord (hors ligne). */
  skipDiscord?: boolean;
  /** Ne pas sonder le site. */
  skipWeb?: boolean;
}
