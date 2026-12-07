import type { Db, PrismaClient } from '@robrun/db';
import { PURGE_KINDS, type PurgeKind } from './constants';

export interface PurgeOutcome {
  kind: PurgeKind;
  skipped?: string;
  count?: number;
  error?: boolean;
}

/**
 * Purges planifiées. Chaque appel ne fait rien si le réglage correspondant est DÉSACTIVÉ (par défaut) : la décision est prise EN BASE
 * par la fonction gardée, qui lit elle-même les durées de conservation. Appelée par la boucle d'entretien du bot.
 */
export async function runPrivacyPurges(prisma: PrismaClient, onError?: (e: unknown) => void): Promise<PurgeOutcome[]> {
  const out: PurgeOutcome[] = [];
  for (const kind of PURGE_KINDS) {
    try {
      const rows = await prisma.$queryRaw<
        { r: { skipped?: string; count?: number } }[]
      >`SELECT public."robrun_privacy_purge"(${kind}) AS r`;
      const r = rows[0]?.r ?? {};
      out.push({ kind, ...(r.skipped ? { skipped: r.skipped } : {}), ...(typeof r.count === 'number' ? { count: r.count } : {}) });
    } catch (e) {
      onError?.(e);
      out.push({ kind, error: true });
    }
  }
  return out;
}

export const PURGE_FLAG: Record<
  PurgeKind,
  'purgeIpEnabled' | 'purgeAuthEnabled' | 'purgeAuditEnabled' | 'purgeAnnouncementsEnabled' | 'anonymizeFormerEnabled'
> = {
  ip: 'purgeIpEnabled',
  auth: 'purgeAuthEnabled',
  audit: 'purgeAuditEnabled',
  announcements: 'purgeAnnouncementsEnabled',
  former_members: 'anonymizeFormerEnabled',
};
export const PURGE_DAYS: Record<
  PurgeKind,
  'ipRetentionDays' | 'authRetentionDays' | 'auditRetentionDays' | 'announcementRetentionDays' | 'formerMemberRetentionDays'
> = {
  ip: 'ipRetentionDays',
  auth: 'authRetentionDays',
  audit: 'auditRetentionDays',
  announcements: 'announcementRetentionDays',
  former_members: 'formerMemberRetentionDays',
};

export interface PurgePreview {
  kind: PurgeKind;
  count: number;
  days: number | null;
}

/** SIMULATION (lecture seule, calculée par la base) : nombre d'éléments qu'une purge concernerait, avec la durée enregistrée ou proposée. */
export async function previewPurge(db: Db, kind: PurgeKind, days?: number): Promise<PurgePreview> {
  const rows = await db.$queryRaw<{ r: { count: number | string; days: number | null } }[]>`
    SELECT public."robrun_privacy_purge_preview"(${kind}, ${days ?? null}::integer) AS r`;
  const r = rows[0]?.r;
  return { kind, count: Number(r?.count ?? 0), days: r?.days ?? null };
}

export async function previewAllPurges(db: Db): Promise<PurgePreview[]> {
  return Promise.all(PURGE_KINDS.map((k) => previewPurge(db, k)));
}
