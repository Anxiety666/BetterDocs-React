import type { PrismaClient } from '@robrun/db';
import { resolveSessionId } from '../sessions/active';
import { CORRECTION_PAGE_SIZE, CORRECTION_MAX_PAGE, type CorrectionAction, type CorrectionScope } from './constants';

/** Une ligne de l'historique des corrections (toutes sources : révisions existantes + ajouts/reprises). */
export interface CorrectionHistoryItem {
  id: string;
  at: string;
  scope: CorrectionScope;
  action: CorrectionAction;
  member: { discordId: string; name: string } | null;
  /** Écriture concernée (contribution ou opération de banque). */
  targetId: string;
  previousAmount: string | null;
  newAmount: string | null;
  reason: string;
  by: string;
  /** Pour une reprise : l'écriture annulée qu'elle remplace. */
  redoOf: string | null;
  sessionId: string | null;
}

export interface CorrectionHistoryPage {
  items: CorrectionHistoryItem[];
  total: number;
  page: number;
  pageSize: number;
  sessionId: string;
}

const dec = (v: { toFixed(n: number): string } | null): string | null => (v ? v.toFixed(0) : null);

/**
 * Historique des corrections d'UNE session (active par défaut), du plus récent au plus ancien. Tout vient de tables en ajout seul :
 * révisions (correction, retrait partiel, annulation) et `FinancialCorrection` (ajout, reprise). Rien n'est reconstitué ni inventé.
 */
export async function listCorrectionHistory(
  prisma: PrismaClient,
  p: {
    scope?: CorrectionScope | undefined;
    memberDiscordId?: string | undefined;
    sessionId?: string | undefined;
    page: number;
    pageSize?: number;
  },
): Promise<CorrectionHistoryPage> {
  const sessionId = await resolveSessionId(prisma, p.sessionId);
  const pageSize = Math.min(Math.max(p.pageSize ?? CORRECTION_PAGE_SIZE, 1), 100);
  const page = Math.min(Math.max(p.page, 1), CORRECTION_MAX_PAGE);
  const take = page * pageSize;
  const wantMember = p.scope !== 'BANK';
  const wantBank = p.scope !== 'MEMBER' && !p.memberDiscordId;

  const [cRev, cRevCount, eRev, eRevCount, adds, addsCount] = await Promise.all([
    wantMember
      ? prisma.contributionRevision.findMany({
          where: { contribution: { sessionId, ...(p.memberDiscordId ? { memberDiscordId: p.memberDiscordId } : {}) } },
          include: { contribution: { select: { memberDiscordId: true, sessionId: true } } },
          orderBy: [{ at: 'desc' }, { id: 'desc' }],
          take,
        })
      : [],
    wantMember
      ? prisma.contributionRevision.count({
          where: { contribution: { sessionId, ...(p.memberDiscordId ? { memberDiscordId: p.memberDiscordId } : {}) } },
        })
      : 0,
    wantBank
      ? prisma.treasuryEntryRevision.findMany({
          where: { entry: { sessionId } },
          include: { entry: { select: { sessionId: true } } },
          orderBy: [{ at: 'desc' }, { id: 'desc' }],
          take,
        })
      : [],
    wantBank ? prisma.treasuryEntryRevision.count({ where: { entry: { sessionId } } }) : 0,
    prisma.financialCorrection.findMany({
      where: {
        sessionId,
        ...(p.scope ? { scope: p.scope } : {}),
        ...(p.memberDiscordId ? { memberDiscordId: p.memberDiscordId } : {}),
      },
      include: { contribution: { select: { amount: true } }, entry: { select: { amount: true } } },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take,
    }),
    prisma.financialCorrection.count({
      where: {
        sessionId,
        ...(p.scope ? { scope: p.scope } : {}),
        ...(p.memberDiscordId ? { memberDiscordId: p.memberDiscordId } : {}),
      },
    }),
  ]);

  const items: CorrectionHistoryItem[] = [];
  const memberIds = new Set<string>();
  for (const r of cRev) {
    const lower =
      r.kind === 'CORRECTED' &&
      r.newAmount !== null &&
      r.newAmount.lt(r.previousAmount) &&
      r.newContributedAt?.getTime() === r.previousContributedAt.getTime() &&
      (r.newComment ?? null) === (r.previousComment ?? null);
    memberIds.add(r.contribution.memberDiscordId);
    items.push({
      id: `cr-${r.id}`,
      at: r.at.toISOString(),
      scope: 'MEMBER',
      action: r.kind === 'CANCELLED' ? 'CANCEL' : lower ? 'REMOVE' : 'CORRECT',
      member: { discordId: r.contribution.memberDiscordId, name: '' },
      targetId: r.contributionId,
      previousAmount: dec(r.previousAmount),
      newAmount: dec(r.newAmount),
      reason: r.reason,
      by: r.byName,
      redoOf: null,
      sessionId: r.contribution.sessionId,
    });
  }
  for (const r of eRev) {
    const lower =
      r.kind === 'CORRECTED' &&
      r.newAmount !== null &&
      r.newAmount.lt(r.previousAmount) &&
      r.newOccurredAt?.getTime() === r.previousOccurredAt.getTime() &&
      (r.newComment ?? null) === (r.previousComment ?? null) &&
      (r.newCategoryId ?? r.previousCategoryId) === r.previousCategoryId;
    items.push({
      id: `er-${r.id}`,
      at: r.at.toISOString(),
      scope: 'BANK',
      action: r.kind === 'CANCELLED' ? 'CANCEL' : lower ? 'REMOVE' : 'CORRECT',
      member: null,
      targetId: r.entryId,
      previousAmount: dec(r.previousAmount),
      newAmount: dec(r.newAmount),
      reason: r.reason,
      by: r.byName,
      redoOf: null,
      sessionId: r.entry.sessionId,
    });
  }
  for (const a of adds) {
    if (a.memberDiscordId) memberIds.add(a.memberDiscordId);
    items.push({
      id: `fc-${a.id}`,
      at: a.at.toISOString(),
      scope: a.scope === 'BANK' ? 'BANK' : 'MEMBER',
      action: a.action === 'REDO' ? 'REDO' : 'ADD',
      member: a.memberDiscordId ? { discordId: a.memberDiscordId, name: '' } : null,
      targetId: a.contributionId ?? a.entryId ?? '',
      previousAmount: null,
      newAmount: dec(a.contribution?.amount ?? a.entry?.amount ?? null),
      reason: a.reason,
      by: a.byName,
      redoOf: a.redoOfContributionId ?? a.redoOfEntryId,
      sessionId: a.sessionId,
    });
  }
  items.sort((x, y) => (x.at === y.at ? (x.id < y.id ? 1 : -1) : x.at < y.at ? 1 : -1));
  const users = memberIds.size
    ? await prisma.user.findMany({
        where: { discordId: { in: [...memberIds] } },
        select: { discordId: true, username: true, robPseudo: true },
      })
    : [];
  const names = new Map(users.map((u) => [u.discordId, u.robPseudo ?? u.username]));
  const pageItems = items.slice((page - 1) * pageSize, page * pageSize).map((i) => ({
    ...i,
    member: i.member ? { discordId: i.member.discordId, name: names.get(i.member.discordId) ?? 'Ancien membre' } : null,
  }));
  return { items: pageItems, total: cRevCount + eRevCount + addsCount, page, pageSize, sessionId };
}
