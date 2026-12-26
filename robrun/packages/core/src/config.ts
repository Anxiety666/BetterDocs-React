import { z } from 'zod';
import { MAX_PRINCIPAL_ADMINS, resolvePrincipalAdmins } from './principal-admins';

/** Snowflake Discord : entier non signé de 17 à 20 chiffres, toujours manipulé en chaîne. */
export const snowflakeSchema = z.string().regex(/^\d{17,20}$/, 'Identifiant Discord invalide');

const PLACEHOLDER = /(change[-_ ]?me|your[-_ ]|exemple|example|xxxx)/i;

const booleanFromEnv = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const positiveInt = (def: number) => z.coerce.number().int().positive().default(def);

/** Entier borné [min, max] avec valeur par défaut. */
const boundedInt = (min: number, max: number, def: number) => z.coerce.number().int().min(min).max(max).default(def);

/** Plafond absolu de la validité d'un rôle mis en cache (secondes) : jamais plus d'une minute. */
export const MAX_PERMISSIONS_CACHE_SECONDS = 60;

/** Liste brute : le détail du format est validé par `resolvePrincipalAdmins` (messages sans valeur). */
const adminIdsSchema = z
  .string()
  .max(MAX_PRINCIPAL_ADMINS * 21 + 64)
  .optional();

const baseShape = {
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL est requis')
    .refine((v) => /^postgres(ql)?:\/\//.test(v), 'DATABASE_URL doit être une URL PostgreSQL'),
  DISCORD_BOT_TOKEN: z.string().min(30, 'DISCORD_BOT_TOKEN est requis'),
  DISCORD_GUILD_ID: snowflakeSchema,
  /**
   * Surcharge de l'API Discord, réservée aux tests automatisés (serveur Discord factice).
   * Refusée en production : voir la validation croisée plus bas.
   */
  DISCORD_API_BASE_URL: z.string().url().optional(),
  DISCORD_AUTHORIZE_URL: z.string().url().optional(),

  /**
   * Validité maximale (s) des rôles mis en cache pour une permission ordinaire (1 à 60). Au-delà, revérification
   * en direct auprès de Discord ; si elle est impossible, la requête est refusée (aucune tolérance).
   */
  PERMISSIONS_MAX_AGE_SECONDS: boundedInt(1, MAX_PERMISSIONS_CACHE_SECONDS, 60),
  /** Validité maximale (s) pour une permission sensible (0 = toujours en direct ; 60 maximum, et jamais plus que l'ordinaire). */
  SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS: boundedInt(0, MAX_PERMISSIONS_CACHE_SECONDS, 10),
  /** Période (min) de la réconciliation de secours exécutée par le bot. */
  RECONCILE_INTERVAL_MINUTES: positiveInt(10),
  /**
   * Temps réel du DISCORD CONTROL CENTER (phase 13.7.4) : « on » ouvre les intents NON privilégiés « Guild Messages » et « Guild Message
   * Reactions » et fait écrire au bot des notifications d'événements (identifiants seulement, jamais de contenu). Désactivé par défaut.
   */
  DISCORD_CENTER_GATEWAY: z.enum(['on', 'off']).default('off'),
};

const webShape = {
  ...baseShape,
  DISCORD_CLIENT_ID: snowflakeSchema,
  DISCORD_CLIENT_SECRET: z.string().min(16, 'DISCORD_CLIENT_SECRET est requis'),
  DISCORD_REDIRECT_URI: z.string().url(),
  /** Administrateurs principaux : identifiants séparés par des virgules (voir `principal-admins.ts`). Au moins un des deux est requis. */
  ADMIN_DISCORD_USER_IDS: adminIdsSchema,
  /** Ancienne variable (un seul identifiant), toujours acceptée seule. */
  ADMIN_DISCORD_USER_ID: snowflakeSchema.optional(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET doit contenir au moins 32 caractères'),
  SESSION_MAX_AGE_HOURS: positiveInt(24),
  SESSION_IDLE_MINUTES: positiveInt(120),
  /** Active la lecture de X-Forwarded-For (uniquement derrière un reverse proxy de confiance). */
  TRUST_PROXY: booleanFromEnv.default(false),
};

function crossChecks(
  v: {
    NODE_ENV: string;
    DISCORD_API_BASE_URL?: string | undefined;
    DISCORD_AUTHORIZE_URL?: string | undefined;
    PERMISSIONS_MAX_AGE_SECONDS: number;
    SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS: number;
  },
  ctx: z.RefinementCtx,
) {
  if (v.SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS > v.PERMISSIONS_MAX_AGE_SECONDS) {
    ctx.addIssue({
      code: 'custom',
      path: ['SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS'],
      message: 'Ne peut pas dépasser PERMISSIONS_MAX_AGE_SECONDS',
    });
  }
  if (v.NODE_ENV === 'production' && (v.DISCORD_API_BASE_URL || v.DISCORD_AUTHORIZE_URL)) {
    ctx.addIssue({ code: 'custom', message: "La surcharge de l'API Discord est interdite en production" });
  }
}

/** Valide la liste des administrateurs principaux ; `required` : au moins un identifiant (le site ne démarre pas sans administrateur). */
function checkAdmins(
  v: { ADMIN_DISCORD_USER_IDS?: string | undefined; ADMIN_DISCORD_USER_ID?: string | undefined },
  ctx: z.RefinementCtx,
  required: boolean,
) {
  const r = resolvePrincipalAdmins(v);
  for (const message of r.issues) ctx.addIssue({ code: 'custom', path: ['ADMIN_DISCORD_USER_IDS'], message });
  if (required && r.source === 'none') {
    ctx.addIssue({
      code: 'custom',
      path: ['ADMIN_DISCORD_USER_IDS'],
      message: 'Au moins un administrateur principal est requis (ADMIN_DISCORD_USER_IDS, ou l’ancienne ADMIN_DISCORD_USER_ID)',
    });
  }
}

const webSchema = z.object({ ...webShape, PRIVACY_ATTEST_KEY: z.string().min(32).max(64).optional() }).superRefine((v, ctx) => {
  crossChecks(v, ctx);
  checkAdmins(v, ctx, true);
  if (v.NODE_ENV === 'production') {
    if (new URL(v.DISCORD_REDIRECT_URI).protocol !== 'https:') {
      ctx.addIssue({ code: 'custom', path: ['DISCORD_REDIRECT_URI'], message: 'HTTPS est obligatoire en production' });
    }
    for (const key of ['SESSION_SECRET', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN'] as const) {
      if (PLACEHOLDER.test(v[key])) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'Valeur factice détectée : renseignez un vrai secret' });
      }
    }
  }
});

/**
 * Variables FACULTATIVES du bot pour les commandes Discord (phase 4). Sans elles, le bot fonctionne comme avant :
 *  - ADMIN_DISCORD_USER_IDS (ou l'ancienne ADMIN_DISCORD_USER_ID) : administrateurs principaux (mêmes droits que sur le site) ; absents = personne n'est exempté de la hiérarchie.
 *  - SITE_URL (ou, à défaut, l'origine de DISCORD_REDIRECT_URI) : lien renvoyé par /site ; absent = /site l'indique.
 */
const botShape = {
  ...baseShape,
  ADMIN_DISCORD_USER_IDS: adminIdsSchema,
  ADMIN_DISCORD_USER_ID: snowflakeSchema.optional(),
  SITE_URL: z.string().url().optional(),
  DISCORD_REDIRECT_URI: z.string().url().optional(),
  /** Rôle PostgreSQL DÉDIÉ au bot (seul autorisé à exécuter les purges RGPD) ; à défaut, DATABASE_URL. */
  BOT_DATABASE_URL: z.string().url().optional(),
};

const botSchema = z.object(botShape).superRefine((v, ctx) => {
  crossChecks(v, ctx);
  checkAdmins(v, ctx, false);
  if (v.NODE_ENV === 'production' && PLACEHOLDER.test(v.DISCORD_BOT_TOKEN)) {
    ctx.addIssue({ code: 'custom', path: ['DISCORD_BOT_TOKEN'], message: 'Valeur factice détectée' });
  }
});

export type WebConfig = ReturnType<typeof toWebConfig>;
export type BotConfig = ReturnType<typeof toBotConfig>;

const DEFAULT_API = 'https://discord.com/api/v10';
const DEFAULT_AUTHORIZE = 'https://discord.com/oauth2/authorize';

function shared(v: z.infer<typeof botSchema>) {
  return {
    nodeEnv: v.NODE_ENV,
    isProduction: v.NODE_ENV === 'production',
    databaseUrl: v.DATABASE_URL,
    botToken: v.DISCORD_BOT_TOKEN,
    guildId: v.DISCORD_GUILD_ID,
    discordApiBase: (v.DISCORD_API_BASE_URL ?? DEFAULT_API).replace(/\/$/, ''),
    discordAuthorizeUrl: v.DISCORD_AUTHORIZE_URL ?? DEFAULT_AUTHORIZE,
    permissionsMaxAgeSeconds: v.PERMISSIONS_MAX_AGE_SECONDS,
    sensitiveMaxAgeSeconds: v.SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS,
    reconcileIntervalMinutes: v.RECONCILE_INTERVAL_MINUTES,
    centerGateway: v.DISCORD_CENTER_GATEWAY === 'on',
  };
}

function toWebConfig(v: z.infer<typeof webSchema>) {
  const redirect = new URL(v.DISCORD_REDIRECT_URI);
  return {
    ...shared(v),
    clientId: v.DISCORD_CLIENT_ID,
    clientSecret: v.DISCORD_CLIENT_SECRET,
    redirectUri: v.DISCORD_REDIRECT_URI,
    /** Origine publique du site, déduite de l'URI de redirection (utilisée pour le contrôle Origin/CSRF). */
    appOrigin: redirect.origin,
    /** Administrateurs principaux (configuration serveur uniquement ; jamais modifiables depuis le site). Au moins un. */
    adminDiscordUserIds: resolvePrincipalAdmins(v).ids as readonly string[],
    sessionSecret: v.SESSION_SECRET,
    sessionMaxAgeMs: v.SESSION_MAX_AGE_HOURS * 3_600_000,
    sessionIdleMs: v.SESSION_IDLE_MINUTES * 60_000,
    trustProxy: v.TRUST_PROXY,
    /** Clé d'attestation des validations RGPD (la base en détient la même copie, illisible par le rôle applicatif). `null` = non configurée : aucune validation possible. */
    privacyAttestKey: v.PRIVACY_ATTEST_KEY ?? null,
  };
}

function toBotConfig(v: z.infer<typeof botSchema>) {
  const siteUrl = v.SITE_URL ?? (v.DISCORD_REDIRECT_URI ? new URL(v.DISCORD_REDIRECT_URI).origin : null);
  return {
    ...shared(v),
    databaseUrl: v.BOT_DATABASE_URL ?? v.DATABASE_URL,
    /** Administrateurs principaux ; liste vide si non configurés (ne correspond à aucun utilisateur). */
    ownerDiscordIds: resolvePrincipalAdmins(v).ids as readonly string[],
    /** @deprecated Compatibilité : premier administrateur principal, chaîne vide si aucun. Le code utilise `ownerDiscordIds`. */
    ownerDiscordId: resolvePrincipalAdmins(v).ids[0] ?? '',
    /** URL publique du site, sans barre finale ; `null` si non configurée. */
    siteUrl: siteUrl ? siteUrl.replace(/\/$/, '') : null,
  };
}

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Configuration invalide :\n - ${issues.join('\n - ')}`);
    this.name = 'ConfigError';
  }
}

function parse<T extends z.ZodType>(schema: T, env: Record<string, string | undefined>): z.infer<T> {
  // Les valeurs vides (ex. "VAR=") sont traitées comme absentes.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    // On n'inclut jamais les valeurs reçues dans le message : seulement les noms de variables.
    throw new ConfigError(result.error.issues.map((i) => `${i.path.join('.') || 'config'} : ${i.message}`));
  }
  return result.data;
}

export function loadWebConfig(env: Record<string, string | undefined> = process.env): WebConfig {
  return toWebConfig(parse(webSchema, env));
}

export function loadBotConfig(env: Record<string, string | undefined> = process.env): BotConfig {
  return toBotConfig(parse(botSchema, env));
}
