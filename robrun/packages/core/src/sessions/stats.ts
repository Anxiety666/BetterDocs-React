import { type Prisma, type PrismaClient } from '@robrun/db';
import { computeBalance } from '../treasury/summary';
import { toSessionDto, type GameSessionDto } from './active';

type Db = Pick<
  PrismaClient,
  'contribution' | 'treasuryEntry' | 'treasuryInitialization' | 'treasuryCategory' | 'gameSession' | '$queryRaw'
>;

const big = (d: Prisma.Decimal | null | undefined): bigint => (d ? BigInt(d.toFixed(0)) : 0n);

/** Chiffres d'une session (chaînes décimales : jamais de Number sur un montant). Les écritures annulées ne comptent pas. */
export interface SessionStats {
  /** Montant rapporté par les membres (contributions actives). */
  earned: string;
  /** Montant dépensé pour les membres (finances individuelles). */
  spent: string;
  /** Rapporté − dépensé (comptabilité individuelle, pas le solde de la banque). */
  net: string;
  contributionCount: number;
  expenseCount: number;
  contributors: number;
  /** Recettes / dépenses collectives de la banque du clan. */
  collectiveIncome: string;
  collectiveExpense: string;
  collectiveIncomeCount: number;
  collectiveExpenseCount: number;
  adjustmentCount: number;
  /** Solde calculé de la banque de la session (null si non initialisée). */
  bankBalance: string | null;
  bankInitialAmount: string | null;
  /** Écritures annulées conservées dans l'historique (information). */
  voidedCount: number;
}

export async function computeSessionStats(db: Db, sessionId: string): Promise<SessionStats> {
  const [contribs, entries, contributors, voidedC, voidedE, bank] = await Promise.all([
    db.contribution.groupBy({
      by: ['kind'],
      where: { sessionId, status: 'ACTIVE' },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    db.treasuryEntry.groupBy({
      by: ['kind', 'direction'],
      where: { sessionId, status: 'ACTIVE' },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    db.contribution.findMany({
      where: { sessionId, status: 'ACTIVE', kind: 'CONTRIBUTION' },
      distinct: ['memberDiscordId'],
      select: { memberDiscordId: true },
    }),
    db.contribution.count({ where: { sessionId, status: { not: 'ACTIVE' } } }),
    db.treasuryEntry.count({ where: { sessionId, status: { not: 'ACTIVE' } } }),
    computeBalance(db, null, sessionId),
  ]);
  const c = (k: 'CONTRIBUTION' | 'EXPENSE') => contribs.find((r) => r.kind === k);
  const e = (k: 'INCOME' | 'EXPENSE' | 'ADJUSTMENT') => entries.filter((r) => r.kind === k);
  const sum = (rows: typeof entries) => rows.reduce((s, r) => s + big(r._sum.amount), 0n);
  const cnt = (rows: typeof entries) => rows.reduce((s, r) => s + r._count._all, 0);
  const earned = big(c('CONTRIBUTION')?._sum.amount);
  const spent = big(c('EXPENSE')?._sum.amount);
  return {
    earned: earned.toString(),
    spent: spent.toString(),
    net: (earned - spent).toString(),
    contributionCount: c('CONTRIBUTION')?._count._all ?? 0,
    expenseCount: c('EXPENSE')?._count._all ?? 0,
    contributors: contributors.length,
    collectiveIncome: sum(e('INCOME')).toString(),
    collectiveExpense: sum(e('EXPENSE')).toString(),
    collectiveIncomeCount: cnt(e('INCOME')),
    collectiveExpenseCount: cnt(e('EXPENSE')),
    adjustmentCount: cnt(e('ADJUSTMENT')),
    bankBalance: bank ? bank.balance.toString() : null,
    bankInitialAmount: bank ? bank.initialization.amount : null,
    voidedCount: voidedC + voidedE,
  };
}

export interface SessionTop {
  discordId: string;
  name: string;
  earned: string;
  spent: string;
}

/** Meilleurs contributeurs d'une session (noms de profil ; l'appelant décide s'il les expose). */
export async function topContributors(db: Pick<PrismaClient, 'contribution' | 'user'>, sessionId: string, take = 5): Promise<SessionTop[]> {
  const rows = await db.contribution.groupBy({
    by: ['memberDiscordId', 'kind'],
    where: { sessionId, status: 'ACTIVE' },
    _sum: { amount: true },
  });
  const per = new Map<string, { earned: bigint; spent: bigint }>();
  for (const r of rows) {
    const cur = per.get(r.memberDiscordId) ?? { earned: 0n, spent: 0n };
    if (r.kind === 'CONTRIBUTION') cur.earned += big(r._sum.amount);
    else cur.spent += big(r._sum.amount);
    per.set(r.memberDiscordId, cur);
  }
  const ranked = [...per.entries()]
    .sort((a, b) => (a[1].earned === b[1].earned ? a[0].localeCompare(b[0]) : a[1].earned > b[1].earned ? -1 : 1))
    .slice(0, take);
  const users = await db.user.findMany({
    where: { discordId: { in: ranked.map(([d]) => d) } },
    select: { discordId: true, username: true, robPseudo: true },
  });
  const names = new Map(users.map((u) => [u.discordId, u.robPseudo ?? u.username]));
  return ranked.map(([discordId, v]) => ({
    discordId,
    name: names.get(discordId) ?? 'Ancien membre',
    earned: v.earned.toString(),
    spent: v.spent.toString(),
  }));
}

export interface SessionListItem extends GameSessionDto {
  /** Chiffres figés à la clôture pour une archive ; calculés en direct pour la session active. */
  stats: SessionStats;
  closedBy: string | null;
}

type FrozenSummary = SessionStats;

export async function listSessions(db: Db): Promise<SessionListItem[]> {
  const rows = await db.gameSession.findMany({ orderBy: { number: 'desc' } });
  const out: SessionListItem[] = [];
  for (const r of rows) {
    const frozen = r.status === 'ARCHIVED' && r.summary ? (r.summary as unknown as FrozenSummary) : null;
    out.push({ ...toSessionDto(r), stats: frozen ?? (await computeSessionStats(db, r.id)), closedBy: r.endedByName });
  }
  return out;
}

export async function getSessionDetail(
  db: Db & Pick<PrismaClient, 'user'>,
  id: string,
): Promise<(SessionListItem & { top: SessionTop[] }) | null> {
  const r = await db.gameSession.findUnique({ where: { id } });
  if (!r) return null;
  const frozen = r.status === 'ARCHIVED' && r.summary ? (r.summary as unknown as FrozenSummary) : null;
  return {
    ...toSessionDto(r),
    stats: frozen ?? (await computeSessionStats(db, r.id)),
    closedBy: r.endedByName,
    top: await topContributors(db, r.id),
  };
}

/** Comparaison de plusieurs sessions (ordre demandé, doublons ignorés, identifiants inconnus ignorés). */
export async function compareSessions(db: Db, ids: string[]): Promise<SessionListItem[]> {
  const unique = [...new Set(ids)];
  const all = await listSessions(db);
  return unique.map((id) => all.find((s) => s.id === id)).filter((s): s is SessionListItem => Boolean(s));
}
