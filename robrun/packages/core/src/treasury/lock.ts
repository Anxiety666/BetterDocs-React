import type { Prisma } from '@robrun/db';

/** Clé du verrou consultatif de la trésorerie (écritures de la caisse et rapprochements sérialisés, volume faible). */
const TREASURY_LOCK_KEY = 5_201_005_001;

/** À appeler au début de toute transaction qui écrit dans la trésorerie : le verrou est libéré à la fin de la transaction. */
export async function lockTreasury(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TREASURY_LOCK_KEY}::bigint)`;
}
