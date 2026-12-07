import { randomBytes } from 'node:crypto';
import type { Prisma } from '@robrun/db';
import type { ChannelKind, EventKind, SourceType } from './constants';
import { channelOf, getFinancialNotificationSettings } from './settings';

/** Sens d'une écriture : une contribution ou une recette est un AJOUT, une dépense un RETRAIT, une régularisation n'est jamais notifiée. */
export function channelKindFor(sourceType: SourceType, kind: string): ChannelKind | null {
  if (sourceType === 'CONTRIBUTION') return kind === 'CONTRIBUTION' ? 'ADDITIONS' : kind === 'EXPENSE' ? 'WITHDRAWALS' : null;
  return kind === 'INCOME' ? 'ADDITIONS' : kind === 'EXPENSE' ? 'WITHDRAWALS' : null;
}

/**
 * Met une notification en file DANS la transaction de l'opération financière : elle existe si et seulement si l'opération est validée
 * (annulation de la transaction = pas de notification). Idempotent (`eventKey` unique : une opération ou une révision = une ligne).
 * Ne lit que les réglages : publication désactivée ou salon absent = rien n'est mis en file. N'appelle JAMAIS Discord : une panne
 * ne peut donc ni annuler ni dupliquer l'opération.
 */
export async function enqueueFinancialNotification(
  tx: Prisma.TransactionClient,
  p: { sourceType: SourceType; sourceId: string; eventKey: string; eventKind: EventKind; kind: string; sessionId: string | null },
): Promise<boolean> {
  const channelKind = channelKindFor(p.sourceType, p.kind);
  if (!channelKind) return false;
  const settings = await getFinancialNotificationSettings(tx);
  const channel = channelOf(settings, channelKind);
  if (!channel.enabled || !channel.channelId) return false;
  const { count } = await tx.financialNotification.createMany({
    data: [
      {
        sourceType: p.sourceType,
        sourceId: p.sourceId,
        eventKey: p.eventKey,
        eventKind: p.eventKind,
        channelKind,
        sessionId: p.sessionId,
        nonce: randomBytes(12).toString('hex'),
      },
    ],
    skipDuplicates: true,
  });
  return count === 1;
}
