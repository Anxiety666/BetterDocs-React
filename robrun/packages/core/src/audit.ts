import type { Db, Prisma } from '@robrun/db';

export type AuditCategory = 'AUTH' | 'PERMISSIONS' | 'SYNC' | 'SYSTEM';

export interface AuditEntry {
  category: AuditCategory;
  /** Identifiant d'action stable, de la forme `ressource.verbe` (ex. `permission.granted`). */
  action: string;
  actorDiscordId?: string | null;
  actorName?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  details?: Prisma.InputJsonValue;
  ip?: string | null;
}

/** Ajout au journal. À appeler dans la même transaction que le changement audité. Jamais de secret dans `details`. */
export async function writeAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      category: entry.category,
      action: entry.action,
      actorDiscordId: entry.actorDiscordId ?? null,
      actorName: entry.actorName?.slice(0, 100) ?? null,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      details: entry.details ?? undefined,
      ip: entry.ip ?? null,
    },
  });
}

export const AUDIT_CATEGORIES: readonly AuditCategory[] = ['AUTH', 'PERMISSIONS', 'SYNC', 'SYSTEM'];
