import type { PrismaClient } from '@robrun/db';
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
