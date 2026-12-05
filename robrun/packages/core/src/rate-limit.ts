import type { PrismaClient } from '@robrun/db';
import type { Logger } from './logger';

/**
 * Limitation de débit à deux niveaux.
 *
 *  1. LOCAL (mémoire du processus, fenêtre glissante exacte) : première barrière, gratuite. Un flot de requêtes est
 *     arrêté sans toucher la base.
 *  2. PARTAGÉ (PostgreSQL, table RateLimitBucket) : source de vérité commune à TOUTES les instances du site. Compteurs par
 *     fenêtre fixe, le glissement étant approximé en pondérant la fenêtre précédente (« sliding window counter »).
 *     Une seule requête SQL atomique par contrôle (INSERT … ON CONFLICT DO UPDATE … RETURNING).
 *
 * Pourquoi PostgreSQL plutôt que Redis : la base est déjà requise et partagée par toutes les instances ; ajouter Redis
 * reviendrait à un service de plus à déployer, sécuriser et surveiller pour un site privé au trafic modeste.
 * Si le magasin partagé est indisponible, le contrôle LOCAL continue de s'appliquer (la limitation ne disparaît pas).
 */

export interface RateResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface RateLimiterDeps {
  prisma: PrismaClient;
  now: () => Date;
  logger?: Logger;
}

// ------------------------------------------------------------------------ niveau local

const g = globalThis as unknown as { __robrunLocalHits?: Map<string, number[]> };
const localHits = (g.__robrunLocalHits ??= new Map<string, number[]>());
const MAX_LOCAL_KEYS = 20_000;

function localCheck(key: string, limit: number, windowMs: number, now: number): RateResult {
  const recent = (localHits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    localHits.set(key, recent);
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - (recent[0] ?? now))) / 1000)) };
  }
  recent.push(now);
  localHits.set(key, recent);
  if (localHits.size > MAX_LOCAL_KEYS) {
    for (const [k, v] of localHits) {
      if (v.every((t) => now - t >= windowMs)) localHits.delete(k);
      if (localHits.size <= MAX_LOCAL_KEYS * 0.8) break;
    }
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

/** Réservé aux tests : vide le niveau local. */
export function resetLocalRateLimits(): void {
  localHits.clear();
}

// ------------------------------------------------------------------------ niveau partagé

const MAX_KEY_LENGTH = 200;
let lastPurgeAt = 0;
const PURGE_EVERY_MS = 10 * 60_000;
const BUCKET_RETENTION_MS = 60 * 60_000;

/**
 * Vérifie (et consomme) une unité du quota `key` : au plus `limit` requêtes par `windowMs`, toutes instances confondues.
 * La même fenêtre doit être utilisée pour une clé donnée.
 */
export async function rateLimit(deps: RateLimiterDeps, key: string, limit: number, windowMs: number): Promise<RateResult> {
  const nowMs = deps.now().getTime();
  const safeKey = key.slice(0, MAX_KEY_LENGTH);

  const local = localCheck(safeKey, limit, windowMs, nowMs);
  if (!local.allowed) return local;

  const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
  const elapsedFraction = (nowMs - windowStartMs) / windowMs;
  try {
    const rows = await deps.prisma.$queryRaw<{ cur: number; prev: number }[]>`
      WITH cur AS (
        INSERT INTO "RateLimitBucket" ("key", "windowStart", "count")
        VALUES (${safeKey}, ${new Date(windowStartMs)}, 1)
        ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimitBucket"."count" + 1
        RETURNING "count"
      )
      SELECT (SELECT "count" FROM cur)::int AS cur,
             COALESCE((SELECT "count" FROM "RateLimitBucket" WHERE "key" = ${safeKey} AND "windowStart" = ${new Date(windowStartMs - windowMs)}), 0)::int AS prev`;
    const row = rows[0];
    const estimated = (row?.cur ?? 1) + (row?.prev ?? 0) * (1 - elapsedFraction);
    void maybePurge(deps, nowMs);
    if (estimated > limit) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowMs * (1 - elapsedFraction)) / 1000)) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch (error) {
    // Magasin partagé indisponible : le niveau local a déjà été appliqué, on continue sans lever d'erreur.
    deps.logger?.warn('Limitation de débit partagée indisponible : contrôle local uniquement', { error });
    return local;
  }
}

/** Supprime les compteurs expirés (appelé de façon opportuniste et par la boucle de maintenance du bot). */
export async function purgeRateLimits(prisma: PrismaClient, now: Date = new Date()): Promise<number> {
  const { count } = await prisma.rateLimitBucket.deleteMany({
    where: { windowStart: { lt: new Date(now.getTime() - BUCKET_RETENTION_MS) } },
  });
  return count;
}

async function maybePurge(deps: RateLimiterDeps, nowMs: number): Promise<void> {
  if (nowMs - lastPurgeAt < PURGE_EVERY_MS) return;
  lastPurgeAt = nowMs;
  await purgeRateLimits(deps.prisma, new Date(nowMs)).catch(() => undefined);
}
