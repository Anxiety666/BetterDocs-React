import { type Prisma, type PrismaClient } from '@robrun/db';
import type { ResolvedPeriod } from '../contributions/period';
import { resolveSessionId } from '../sessions/active';
import { getCurrentInitialization } from './initialization';

/**
 * Historique chronologique de la caisse : fusion, à la lecture, des contributions de la phase 3 (SANS copie) et des opérations
 * collectives. Les champs sensibles des contributions (nom du joueur, commentaire, enregistreur) ne sont renvoyés — et ne sont
 * recherchables — qu'avec les droits financiers correspondants : la trésorerie n'élargit jamais l'accès aux finances individuelles.
 */

export const LEDGER_SOURCES = ['all', 'contributions', 'collective'] as const;
export const LEDGER_STATUSES = ['all', 'active', 'cancelled'] as const;
export const MAX_LEDGER_PAGE_SIZE = 100;
/** Fenêtre maximale parcourue (page × taille) : l'historique reste borné (ex. 50 pages de 100). */
export const MAX_LEDGER_WINDOW = 5000;

export type LedgerKind = 'player_in' | 'player_out' | 'income' | 'expense' | 'adjustment';

export interface LedgerLine {
  /** `c:<id>` (contribution) ou `e:<id>` (opération collective). */
  key: string;
  refId: string;
  source: 'contribution' | 'collective';
  kind: LedgerKind;
  direction: 'IN' | 'OUT';
  amount: string;
  originalAmount: string;
  occurredAt: string;
  recordedAt: string;
  label: string;
  categoryId: string | null;
  categoryName: string | null;
  memberName: string | null;
  comment: string | null;
  recordedBy: string | null;
  channel: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  /** Compté dans le solde : actif ET daté à partir de l'initialisation. */
  counted: boolean;
  version: number;
  /** Une opération collective active (hors régularisation) peut être corrigée ou annulée ; une contribution se corrige depuis la fiche du joueur. */
  editable: boolean;
}

export interface LedgerViewer {
  /** Peut voir les noms des joueurs (`contributions.view`). */
  members: boolean;
  /** Peut voir commentaires et enregistreurs des finances individuelles (`contributions.history.view`). */
  details: boolean;
}

export interface LedgerQuery {
  period: ResolvedPeriod;
  source: (typeof LEDGER_SOURCES)[number];
  direction?: 'IN' | 'OUT' | undefined;
  categoryId?: string | undefined;
  status: (typeof LEDGER_STATUSES)[number];
  q?: string | undefined;
  page: number;
  pageSize: number;
  viewer: LedgerViewer;
  /** Session lue (active par défaut ; une archive reste consultable en lecture seule). */
  sessionId?: string | undefined;
}

export interface LedgerPage {
  lines: LedgerLine[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  /** Fenêtre dépassée : affinez les filtres. */
  truncated: boolean;
  initializedAt: string | null;
}

const nonEmpty = (v: string | null | undefined) => (v?.trim() ? v.trim() : null);

export async function listTreasuryLedger(prisma: PrismaClient, p: LedgerQuery): Promise<LedgerPage> {
  const sid = await resolveSessionId(prisma, p.sessionId);
  const init = await getCurrentInitialization(prisma, sid);
  const take = Math.min(p.page * p.pageSize, MAX_LEDGER_WINDOW);
  const q = p.q?.trim() ? p.q.trim().slice(0, 64) : undefined;
  const range = (field: 'contributedAt' | 'occurredAt') => ({
    [field]: { ...(p.period.from ? { gte: p.period.from } : {}), ...(p.period.to ? { lt: p.period.to } : {}) },
  });
  const status = p.status === 'all' ? {} : { status: p.status === 'active' ? ('ACTIVE' as const) : ('CANCELLED' as const) };

  // --- contributions (finances individuelles)
  const wantContribs = p.source !== 'collective' && !p.categoryId;
  const contribSearch: Prisma.ContributionWhereInput[] = [];
  if (q) {
    if (p.viewer.members)
      contribSearch.push(
        { member: { username: { contains: q, mode: 'insensitive' } } },
        { member: { globalName: { contains: q, mode: 'insensitive' } } },
      );
    if (p.viewer.details) contribSearch.push({ comment: { contains: q, mode: 'insensitive' } });
  }
  // Recherche demandée mais aucun champ des finances individuelles n'est visible : aucune contribution ne peut correspondre.
  const contribWhere: Prisma.ContributionWhereInput = {
    sessionId: sid,
    ...range('contributedAt'),
    ...status,
    ...(p.direction ? { kind: p.direction === 'IN' ? 'CONTRIBUTION' : 'EXPENSE' } : {}),
    ...(q ? { OR: contribSearch } : {}),
  };
  const skipContribs = !wantContribs || (q !== undefined && contribSearch.length === 0);

  // --- opérations collectives
  const wantEntries = p.source !== 'contributions';
  const entryWhere: Prisma.TreasuryEntryWhereInput = {
    sessionId: sid,
    ...range('occurredAt'),
    ...status,
    ...(p.direction ? { direction: p.direction } : {}),
    ...(p.categoryId ? { categoryId: p.categoryId } : {}),
    ...(q
      ? {
          OR: [
            { comment: { contains: q, mode: 'insensitive' } },
            { recordedByName: { contains: q, mode: 'insensitive' } },
            { category: { name: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [cRows, cCount, eRows, eCount] = await Promise.all([
    skipContribs
      ? Promise.resolve([])
      : prisma.contribution.findMany({
          where: contribWhere,
          orderBy: [{ contributedAt: 'desc' }, { id: 'desc' }],
          take,
          include: { member: { select: { username: true, globalName: true } } },
        }),
    skipContribs ? Promise.resolve(0) : prisma.contribution.count({ where: contribWhere }),
    wantEntries
      ? prisma.treasuryEntry.findMany({
          where: entryWhere,
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          take,
          include: { category: { select: { id: true, name: true } } },
        })
      : Promise.resolve([]),
    wantEntries ? prisma.treasuryEntry.count({ where: entryWhere }) : Promise.resolve(0),
  ]);

  const countedFrom = init?.effectiveAt.getTime() ?? Number.POSITIVE_INFINITY;
  const lines: LedgerLine[] = [];
  for (const c of cRows) {
    const incoming = c.kind === 'CONTRIBUTION';
    const name = p.viewer.members ? (nonEmpty(c.member.globalName) ?? c.member.username) : null;
    lines.push({
      key: `c:${c.id}`,
      refId: c.id,
      source: 'contribution',
      kind: incoming ? 'player_in' : 'player_out',
      direction: incoming ? 'IN' : 'OUT',
      amount: c.amount.toFixed(0),
      originalAmount: c.originalAmount.toFixed(0),
      occurredAt: c.contributedAt.toISOString(),
      recordedAt: c.recordedAt.toISOString(),
      label: incoming
        ? name
          ? `Argent rapporté par ${name}`
          : 'Argent rapporté par un joueur'
        : name
          ? `Argent dépensé pour ${name}`
          : 'Argent dépensé pour un joueur',
      categoryId: null,
      categoryName: incoming ? 'Argent rapporté par les joueurs' : 'Argent dépensé pour les joueurs',
      memberName: name,
      comment: p.viewer.details ? c.comment : null,
      recordedBy: p.viewer.details ? c.recordedByName : null,
      channel: null,
      status: c.status,
      counted: c.status === 'ACTIVE' && c.contributedAt.getTime() >= countedFrom,
      version: c.version,
      editable: false,
    });
  }
  for (const e of eRows) {
    const adjustment = e.kind === 'ADJUSTMENT';
    lines.push({
      key: `e:${e.id}`,
      refId: e.id,
      source: 'collective',
      kind: adjustment ? 'adjustment' : e.kind === 'INCOME' ? 'income' : 'expense',
      direction: e.direction,
      amount: e.amount.toFixed(0),
      originalAmount: e.originalAmount.toFixed(0),
      occurredAt: e.occurredAt.toISOString(),
      recordedAt: e.recordedAt.toISOString(),
      label: adjustment
        ? 'Régularisation de la caisse'
        : (e.category?.name ?? (e.kind === 'INCOME' ? 'Recette collective' : 'Dépense collective')),
      categoryId: e.categoryId,
      categoryName: e.category?.name ?? null,
      memberName: null,
      comment: e.comment,
      recordedBy: e.recordedByName,
      channel: e.source,
      status: e.status,
      counted: e.status === 'ACTIVE' && e.occurredAt.getTime() >= countedFrom,
      version: e.version,
      editable: !adjustment && e.status === 'ACTIVE',
    });
  }
  lines.sort((a, b) => (a.occurredAt === b.occurredAt ? (a.key < b.key ? 1 : -1) : a.occurredAt < b.occurredAt ? 1 : -1));
  const start = (p.page - 1) * p.pageSize;
  const total = cCount + eCount;
  return {
    lines: lines.slice(start, start + p.pageSize),
    total,
    page: p.page,
    pageSize: p.pageSize,
    hasMore: start + p.pageSize < total,
    truncated: p.page * p.pageSize > MAX_LEDGER_WINDOW,
    initializedAt: init?.effectiveAt.toISOString() ?? null,
  };
}
