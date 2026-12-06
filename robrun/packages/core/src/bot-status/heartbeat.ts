import type { PrismaClient } from '@robrun/db';

/** Le bot écrit un signal de vie toutes les 30 s ; au-delà de 3 signaux manqués, l'état n'est plus « connecté » (jamais). */
export const HEARTBEAT_INTERVAL_MS = 30_000;
export const HEARTBEAT_STALE_SECONDS = 90;

/**
 * Signal de vie. `beatAt` est posé par l'horloge de PostgreSQL (`now()`), jamais par celle du bot : le site compare avec la
 * même horloge, donc aucun faux « connecté »/« déconnecté » dû à un décalage d'horloge entre machines.
 */
export async function recordHeartbeat(
  prisma: PrismaClient,
  p: { version: string; startedAt: Date; gatewayConnected: boolean },
): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "BotHeartbeat" ("id", "beatAt", "startedAt", "gatewayConnected", "version")
    VALUES ('bot', now(), ${p.startedAt}, ${p.gatewayConnected}, ${p.version.slice(0, 40)})
    ON CONFLICT ("id") DO UPDATE SET
      "beatAt" = now(),
      "startedAt" = EXCLUDED."startedAt",
      "gatewayConnected" = EXCLUDED."gatewayConnected",
      "version" = EXCLUDED."version"`;
}

/** Résultat d'une synchronisation. `error` DOIT déjà être nettoyé (voir `sanitizeErrorMessage`). */
export async function recordSyncResult(prisma: PrismaClient, result: { ok: true } | { ok: false; error: string }): Promise<void> {
  if (result.ok) {
    await prisma.$executeRaw`
      UPDATE "BotHeartbeat" SET "lastSyncAt" = now(), "lastSyncOkAt" = now(), "lastSyncError" = NULL WHERE "id" = 'bot'`;
  } else {
    await prisma.$executeRaw`
      UPDATE "BotHeartbeat" SET "lastSyncAt" = now(), "lastSyncError" = ${result.error.slice(0, 300)} WHERE "id" = 'bot'`;
  }
}

/** Arrêt volontaire : l'état « déconnecté » est déclaré tout de suite, sans attendre l'expiration du signal. */
export async function recordBotStopped(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRaw`UPDATE "BotHeartbeat" SET "beatAt" = now(), "gatewayConnected" = false WHERE "id" = 'bot'`;
}

export type BotState = 'connected' | 'disconnected' | 'unknown';
export type BotStateReason = 'ok' | 'never_seen' | 'signal_expired' | 'gateway_down';
export type SyncState = 'ok' | 'error' | 'unknown';

export interface BotStatus {
  state: BotState;
  reason: BotStateReason;
  /** ISO 8601 ; null si le bot ne s'est jamais manifesté. */
  lastHeartbeatAt: string | null;
  heartbeatAgeSeconds: number | null;
  /** Durée depuis le démarrage, UNIQUEMENT quand le bot est réellement connecté (jamais extrapolée d'un signal périmé). */
  uptimeSeconds: number | null;
  version: string | null;
  syncState: SyncState;
  lastSyncAt: string | null;
  lastSyncOkAt: string | null;
  /** Message déjà nettoyé à l'écriture ; nettoyé de nouveau en lecture (défense en profondeur). */
  lastSyncError: string | null;
}

interface Row {
  beatAt: Date;
  startedAt: Date;
  gatewayConnected: boolean;
  version: string;
  lastSyncAt: Date | null;
  lastSyncOkAt: Date | null;
  lastSyncError: string | null;
  ageSeconds: number;
  uptimeSeconds: number;
}

/**
 * État du bot calculé À LA LECTURE avec l'horloge de PostgreSQL.
 *  - aucun signal enregistré                    → inconnu ;
 *  - signal plus ancien que le seuil            → INCONNU (jamais connecté, quelle que soit sa dernière valeur) ;
 *  - signal récent, passerelle Discord coupée   → déconnecté ;
 *  - signal récent, passerelle Discord active   → connecté.
 */
export async function readBotStatus(
  prisma: PrismaClient,
  sanitize: (message: string) => string = (m) => m,
  staleSeconds = HEARTBEAT_STALE_SECONDS,
): Promise<BotStatus> {
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT "beatAt", "startedAt", "gatewayConnected", "version", "lastSyncAt", "lastSyncOkAt", "lastSyncError",
           EXTRACT(EPOCH FROM (now() - "beatAt"))::float8 AS "ageSeconds",
           EXTRACT(EPOCH FROM ("beatAt" - "startedAt"))::float8 AS "uptimeSeconds"
    FROM "BotHeartbeat" WHERE "id" = 'bot'`;
  const row = rows[0];
  if (!row) {
    return {
      state: 'unknown',
      reason: 'never_seen',
      lastHeartbeatAt: null,
      heartbeatAgeSeconds: null,
      uptimeSeconds: null,
      version: null,
      syncState: 'unknown',
      lastSyncAt: null,
      lastSyncOkAt: null,
      lastSyncError: null,
    };
  }
  const age = Math.max(0, Number(row.ageSeconds));
  const stale = age > staleSeconds;
  let state: BotState;
  let reason: BotStateReason;
  if (stale) {
    state = 'unknown';
    reason = 'signal_expired';
  } else if (!row.gatewayConnected) {
    state = 'disconnected';
    reason = 'gateway_down';
  } else {
    state = 'connected';
    reason = 'ok';
  }
  const error = row.lastSyncError ? sanitize(row.lastSyncError) : null;
  return {
    state,
    reason,
    lastHeartbeatAt: row.beatAt.toISOString(),
    heartbeatAgeSeconds: Math.round(age),
    uptimeSeconds: state === 'connected' ? Math.max(0, Math.round(Number(row.uptimeSeconds))) : null,
    version: row.version,
    syncState: !row.lastSyncAt ? 'unknown' : error ? 'error' : 'ok',
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    lastSyncOkAt: row.lastSyncOkAt?.toISOString() ?? null,
    lastSyncError: error,
  };
}
