import type { PrismaClient } from '@robrun/db';
import { rateLimit } from '../rate-limit';
import { BUDGET, STALE_FACTOR, type IntelError, type Provider } from './constants';
import { ProviderError } from './http';

/**
 * Cache PARTAGÉ site + bot (table IntelCache). Un seul appel réseau par clé et par fenêtre, quelles que soient les instances :
 *  - donnée fraîche → servie sans appel ;
 *  - sinon l'appel est « réservé » (UPDATE conditionnel atomique) : un seul processus appelle le fournisseur, les autres servent l'ancienne donnée ;
 *  - quota de requêtes par fournisseur (RateLimitBucket) et recul exponentiel après erreur ; 429 → Retry-After respecté ;
 *  - en cas d'échec la dernière donnée valide reste servie, marquée « périmée » ; sans donnée : « indisponible ».
 */
export type IntelStatus = 'fresh' | 'stale' | 'unavailable';
export interface IntelResult<T> {
  status: IntelStatus;
  data: T | null;
  fetchedAt: Date | null;
  error: IntelError | null;
  /** Vrai si CET appel a interrogé le fournisseur (sert à borner le travail d'arrière-plan). */
  fetched: boolean;
}
export interface IntelDeps {
  prisma: PrismaClient;
  now: () => Date;
}
export interface IntelSpec<T> {
  cacheKey: string;
  provider: Provider;
  ttlMs: number;
  fetch: () => Promise<T>;
}

const CLAIM_MS = 15_000;
const MAX_BACKOFF_MS = 15 * 60_000;
const NEVER = new Date(0);
const SELECT = { payload: true, fetchedAt: true, lastError: true, retryAfter: true } as const;

interface Row {
  payload: unknown;
  fetchedAt: Date;
  lastError: string | null;
  retryAfter: Date | null;
}

const asError = (v: string | null): IntelError | null => (v ? (v as IntelError) : null);

/** Fraîche tant que l'âge ≤ TTL ; « périmée » au-delà (ou dès qu'une actualisation a échoué après le TTL) ; « indisponible » sans donnée. */
function toResult<T>(row: Row | null, ttlMs: number, now: Date, fetched: boolean, error: IntelError | null): IntelResult<T> {
  if (!row || row.payload === null || row.fetchedAt.getTime() === NEVER.getTime()) {
    return { status: 'unavailable', data: null, fetchedAt: null, error: error ?? asError(row?.lastError ?? null), fetched };
  }
  const age = now.getTime() - row.fetchedAt.getTime();
  const status: IntelStatus = age <= ttlMs * STALE_FACTOR ? 'fresh' : 'stale';
  return { status, data: row.payload as T, fetchedAt: row.fetchedAt, error: error ?? asError(row.lastError), fetched };
}

/** Lecture seule du cache (aucun appel réseau). */
export async function peekIntel<T>(deps: IntelDeps, cacheKey: string, ttlMs: number): Promise<IntelResult<T>> {
  const row = await deps.prisma.intelCache.findUnique({ where: { key: cacheKey }, select: SELECT });
  return toResult<T>(row, ttlMs, deps.now(), false, null);
}

export async function getIntel<T>(deps: IntelDeps, spec: IntelSpec<T>): Promise<IntelResult<T>> {
  const now = deps.now();
  const row = await deps.prisma.intelCache.findUnique({ where: { key: spec.cacheKey }, select: SELECT });
  const have = row !== null && row.payload !== null && row.fetchedAt.getTime() > 0;
  if (have && now.getTime() - row.fetchedAt.getTime() < spec.ttlMs) return toResult<T>(row, spec.ttlMs, now, false, null);
  // Recul actif (erreurs répétées, 429) : on ne retente pas, on sert l'existant.
  if (row?.retryAfter && row.retryAfter.getTime() > now.getTime()) return toResult<T>(row, spec.ttlMs, now, false, asError(row.lastError));

  // Réservation atomique : un seul appelant (site ou bot) interroge le fournisseur pour cette clé.
  const claimed = await deps.prisma.$executeRaw`
    INSERT INTO "IntelCache" ("key", "provider", "payload", "fetchedAt", "attemptAt")
    VALUES (${spec.cacheKey}, ${spec.provider}, 'null'::jsonb, ${NEVER}, ${now})
    ON CONFLICT ("key") DO UPDATE SET "attemptAt" = ${now}
    WHERE "IntelCache"."attemptAt" IS NULL OR "IntelCache"."attemptAt" < ${new Date(now.getTime() - CLAIM_MS)}`;
  if (claimed === 0) return toResult<T>(row, spec.ttlMs, now, false, null);

  // Le quota n'est débité qu'après la réservation : les appelants en attente ne consomment pas le budget du fournisseur.
  const budget = BUDGET[spec.provider];
  const allowed = await rateLimit({ prisma: deps.prisma, now: deps.now }, `intel:${spec.provider}`, budget.limit, budget.windowMs);
  if (!allowed.allowed) {
    await deps.prisma.$executeRaw`UPDATE "IntelCache" SET "attemptAt" = NULL WHERE "key" = ${spec.cacheKey}`;
    return toResult<T>(row, spec.ttlMs, now, false, 'budget');
  }

  try {
    const data = await spec.fetch();
    const fetchedAt = deps.now();
    await deps.prisma.$executeRaw`
      UPDATE "IntelCache" SET "payload" = ${JSON.stringify(data)}::jsonb, "fetchedAt" = ${fetchedAt}, "failures" = 0, "lastError" = NULL, "retryAfter" = NULL
      WHERE "key" = ${spec.cacheKey}`;
    return { status: 'fresh', data, fetchedAt, error: null, fetched: true };
  } catch (e) {
    const code: IntelError = e instanceof ProviderError ? e.code : 'unknown';
    const failures =
      (await deps.prisma.intelCache.findUnique({ where: { key: spec.cacheKey }, select: { failures: true } }))?.failures ?? 0;
    const backoff =
      e instanceof ProviderError && e.retryAfterSeconds
        ? e.retryAfterSeconds * 1000
        : Math.min(MAX_BACKOFF_MS, 30_000 * 2 ** Math.min(failures, 6));
    await deps.prisma.intelCache.update({
      where: { key: spec.cacheKey },
      data: { failures: failures + 1, lastError: code, retryAfter: new Date(deps.now().getTime() + Math.max(backoff, 10_000)) },
    });
    const after = await deps.prisma.intelCache.findUnique({ where: { key: spec.cacheKey }, select: SELECT });
    return toResult<T>(after, spec.ttlMs, now, true, code);
  }
}
