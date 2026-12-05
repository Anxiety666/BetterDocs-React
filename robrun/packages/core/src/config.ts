import { z } from 'zod';

/** Snowflake Discord : entier non signé de 17 à 20 chiffres, toujours manipulé en chaîne. */
export const snowflakeSchema = z.string().regex(/^\d{17,20}$/, 'Identifiant Discord invalide');

const PLACEHOLDER = /(change[-_ ]?me|your[-_ ]|exemple|example|xxxx)/i;

const booleanFromEnv = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const positiveInt = (def: number) =>
  z.coerce.number().int().positive().default(def);

const baseShape = {
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL est requis').refine((v) => /^postgres(ql)?:\/\//.test(v), 'DATABASE_URL doit être une URL PostgreSQL'),
  DISCORD_BOT_TOKEN: z.string().min(30, 'DISCORD_BOT_TOKEN est requis'),
  DISCORD_GUILD_ID: snowflakeSchema,
  /**
   * Surcharge de l'API Discord, réservée aux tests automatisés (serveur Discord factice).
   * Refusée en production : voir la validation croisée plus bas.
   */
  DISCORD_API_BASE_URL: z.string().url().optional(),
  DISCORD_AUTHORIZE_URL: z.string().url().optional(),

  /** Fraîcheur maximale (s) d'une vérification de rôles pour une permission ordinaire. */
  PERMISSIONS_MAX_AGE_SECONDS: positiveInt(300),
  /** Fraîcheur maximale (s) pour une permission sensible : au-delà, vérification Discord en direct obligatoire. */
  SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS: positiveInt(60),
  /** Si Discord est injoignable : durée (s) pendant laquelle une vérification ordinaire reste tolérée (jamais pour le sensible). */
  PERMISSIONS_STALE_GRACE_SECONDS: positiveInt(3600),
  /** Période (min) de la réconciliation de secours exécutée par le bot. */
  RECONCILE_INTERVAL_MINUTES: positiveInt(10),
};

const webShape = {
  ...baseShape,
  DISCORD_CLIENT_ID: snowflakeSchema,
  DISCORD_CLIENT_SECRET: z.string().min(16, 'DISCORD_CLIENT_SECRET est requis'),
  DISCORD_REDIRECT_URI: z.string().url(),
  ADMIN_DISCORD_USER_ID: snowflakeSchema,
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET doit contenir au moins 32 caractères'),
  SESSION_MAX_AGE_HOURS: positiveInt(24),
  SESSION_IDLE_MINUTES: positiveInt(120),
  /** Active la lecture de X-Forwarded-For (uniquement derrière un reverse proxy de confiance). */
  TRUST_PROXY: booleanFromEnv.default(false),
};

function crossChecks(
  v: { NODE_ENV: string; DISCORD_API_BASE_URL?: string | undefined; DISCORD_AUTHORIZE_URL?: string | undefined },
  ctx: z.RefinementCtx,
) {
  if (v.NODE_ENV === 'production' && (v.DISCORD_API_BASE_URL || v.DISCORD_AUTHORIZE_URL)) {
    ctx.addIssue({ code: 'custom', message: "La surcharge de l'API Discord est interdite en production" });
  }
}

const webSchema = z.object(webShape).superRefine((v, ctx) => {
  crossChecks(v, ctx);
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

const botSchema = z.object(baseShape).superRefine((v, ctx) => {
  crossChecks(v, ctx);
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
    staleGraceSeconds: v.PERMISSIONS_STALE_GRACE_SECONDS,
    reconcileIntervalMinutes: v.RECONCILE_INTERVAL_MINUTES,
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
    adminDiscordUserId: v.ADMIN_DISCORD_USER_ID,
    sessionSecret: v.SESSION_SECRET,
    sessionMaxAgeMs: v.SESSION_MAX_AGE_HOURS * 3_600_000,
    sessionIdleMs: v.SESSION_IDLE_MINUTES * 60_000,
    trustProxy: v.TRUST_PROXY,
  };
}

function toBotConfig(v: z.infer<typeof botSchema>) {
  return shared(v);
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
