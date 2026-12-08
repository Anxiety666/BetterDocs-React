import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { ERROR_LABELS, NOTIFICATION_PAGE_SIZE, type NotificationStatus } from './constants';

export interface NotificationItem {
  id: string;
  createdAt: string;
  sourceType: string;
  eventKind: string;
  channelKind: string;
  status: NotificationStatus;
  attempts: number;
  error: { code: string; label: string } | null;
  sentAt: string | null;
  /** Fin de l'identifiant de l'opération (jamais de montant ni de nom). */
  reference: string;
}
export interface NotificationPage {
  items: NotificationItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<NotificationStatus, number>;
}

/** Nombre de notifications en échec (à relancer) : alimente l'alerte d'administration. Aucune donnée financière. */
export async function countFailedFinancialNotifications(prisma: PrismaClient): Promise<number> {
  return prisma.financialNotification.count({ where: { status: 'FAILED' } });
}

/** File d'envoi : états, erreurs (codes stables) et références. Aucune donnée financière ni personnelle. */
export async function listFinancialNotifications(
  prisma: PrismaClient,
  p: { status?: NotificationStatus | undefined; page: number },
): Promise<NotificationPage> {
  const page = Math.min(Math.max(p.page, 1), 200);
  const where = p.status ? { status: p.status } : {};
  const [rows, total, grouped] = await Promise.all([
    prisma.financialNotification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * NOTIFICATION_PAGE_SIZE,
      take: NOTIFICATION_PAGE_SIZE,
    }),
    prisma.financialNotification.count({ where }),
    prisma.financialNotification.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const counts: Record<NotificationStatus, number> = { PENDING: 0, SENT: 0, FAILED: 0, SKIPPED: 0 };
  for (const g of grouped) counts[g.status as NotificationStatus] = g._count._all;
  return {
    items: rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      sourceType: r.sourceType,
      eventKind: r.eventKind,
      channelKind: r.channelKind,
      status: r.status as NotificationStatus,
      attempts: r.attempts,
      error: r.lastError
        ? { code: r.lastError, label: (ERROR_LABELS as Record<string, string>)[r.lastError] ?? ERROR_LABELS.unknown }
        : null,
      sentAt: r.sentAt?.toISOString() ?? null,
      reference: r.sourceId.slice(-10),
    })),
    total,
    page,
    pageSize: NOTIFICATION_PAGE_SIZE,
    counts,
  };
}

/**
 * Relance les envois en échec (un seul identifiant, ou tous). Seuls les échecs sont relancés : un message envoyé ne l'est jamais deux fois
 * (déclencheur de base). Le nonce reste le même, donc Discord refuse aussi un doublon récent.
 */
export async function retryFinancialNotifications(
  prisma: PrismaClient,
  actor: { discordId: string; username: string; ip?: string | null },
  p: { id?: string | undefined },
  now: Date,
): Promise<{ retried: number }> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.financialNotification.updateMany({
      where: { status: 'FAILED', ...(p.id ? { id: p.id } : {}) },
      data: { status: 'PENDING', attempts: 0, lastError: null, lockedUntil: null, nextAttemptAt: now },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'finance_notification.retry',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'finance_notification',
      targetId: p.id ?? null,
      details: { retried: count },
      ip: actor.ip ?? null,
    });
    return { retried: count };
  });
}
