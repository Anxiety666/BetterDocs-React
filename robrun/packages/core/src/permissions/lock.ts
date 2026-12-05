import type { Db } from '@robrun/db';

/** Clé du verrou consultatif qui sérialise toute modification des octrois de permissions (rare : sans incidence sur les performances). */
const PERMISSIONS_LOCK_KEY = 'robrun:permissions-write';

/**
 * Verrou transactionnel (pg_advisory_xact_lock) : à appeler en début de transaction avant de LIRE l'état à modifier.
 * Il est libéré à la fin de la transaction. Deux modifications simultanées s'exécutent donc l'une après l'autre,
 * chacune sur l'état laissé par la précédente (pas de mise à jour perdue, pas de décision prise sur un état périmé).
 */
export async function lockPermissionWrites(tx: Db): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${PERMISSIONS_LOCK_KEY}))`;
}
