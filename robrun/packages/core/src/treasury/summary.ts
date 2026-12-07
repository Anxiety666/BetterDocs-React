import { Prisma, type PrismaClient } from '@robrun/db';
import { CLAN_TIMEZONE, type ResolvedPeriod } from '../contributions/period';
import { resolveSessionId } from '../sessions/active';
import { getCurrentInitialization, toInitializationDto, type InitializationDto } from './initialization';

/**
 * Calcul EXACT du solde de la caisse (BigInt, jamais de flottant).
 *
 *   solde = montant déclaré à l'initialisation
 *         + Σ contributions ACTIVES « rapportées »    datées à partir de l'initialisation   (entrée)
 *         − Σ contributions ACTIVES « dépensées »     datées à partir de l'initialisation   (sortie)
 *         + Σ recettes collectives ACTIVES  − Σ dépenses collectives ACTIVES (idem)
 *         ± Σ régularisations (rapprochement)
 *
 * Il n'existe AUCUNE copie des contributions dans la trésorerie : le solde les lit à la source, donc une contribution ne peut
 * pas être comptée deux fois, et une correction (montant, date) ou une annulation se répercute immédiatement. Les opérations datées
 * AVANT l'initialisation ne sont jamais comptées (le montant déclaré les contient déjà).
 */

type Db = Pick<
  PrismaClient,
  'contribution' | 'treasuryEntry' | 'treasuryCategory' | 'treasuryInitialization' | 'gameSession' | '$queryRaw'
>;

export interface Flows {
  contribIn: bigint;
  contribInCount: number;
  playerOut: bigint;
  playerOutCount: number;
  collectiveIn: bigint;
  collectiveInCount: number;
  collectiveOut: bigint;
  collectiveOutCount: number;
  adjIn: bigint;
  adjInCount: number;
  adjOut: bigint;
  adjOutCount: number;
}

const big = (d: Prisma.Decimal | null | undefined): bigint => (d ? BigInt(d.toFixed(0)) : 0n);

const dateRange = (from: Date, to: Date | null) => ({ gte: from, ...(to ? { lt: to } : {}) });

/** Mouvements comptés sur [from, to[ (to = null : sans borne haute). `from` est supposé déjà ≥ date d'initialisation. */
export async function computeFlows(db: Db, from: Date, to: Date | null, sessionId?: string): Promise<Flows> {
  const sid = await resolveSessionId(db, sessionId);
  const [contribs, entries] = await Promise.all([
    db.contribution.groupBy({
      by: ['kind'],
      where: { sessionId: sid, status: 'ACTIVE', contributedAt: dateRange(from, to) },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    db.treasuryEntry.groupBy({
      by: ['kind', 'direction'],
      where: { sessionId: sid, status: 'ACTIVE', occurredAt: dateRange(from, to) },
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);
  const c = (kind: 'CONTRIBUTION' | 'EXPENSE') => contribs.find((r) => r.kind === kind);
  const e = (kind: 'INCOME' | 'EXPENSE' | 'ADJUSTMENT', direction: 'IN' | 'OUT') =>
    entries.find((r) => r.kind === kind && r.direction === direction);
  return {
    contribIn: big(c('CONTRIBUTION')?._sum.amount),
    contribInCount: c('CONTRIBUTION')?._count._all ?? 0,
    playerOut: big(c('EXPENSE')?._sum.amount),
    playerOutCount: c('EXPENSE')?._count._all ?? 0,
    collectiveIn: big(e('INCOME', 'IN')?._sum.amount),
    collectiveInCount: e('INCOME', 'IN')?._count._all ?? 0,
    collectiveOut: big(e('EXPENSE', 'OUT')?._sum.amount),
    collectiveOutCount: e('EXPENSE', 'OUT')?._count._all ?? 0,
    adjIn: big(e('ADJUSTMENT', 'IN')?._sum.amount),
    adjInCount: e('ADJUSTMENT', 'IN')?._count._all ?? 0,
    adjOut: big(e('ADJUSTMENT', 'OUT')?._sum.amount),
    adjOutCount: e('ADJUSTMENT', 'OUT')?._count._all ?? 0,
  };
}

export const incomeOf = (f: Flows): bigint => f.contribIn + f.collectiveIn;
export const expenseOf = (f: Flows): bigint => f.playerOut + f.collectiveOut;
export const adjustmentNetOf = (f: Flows): bigint => f.adjIn - f.adjOut;
/** Variation de solde : recettes − dépenses ± régularisations. */
export const netOf = (f: Flows): bigint => incomeOf(f) - expenseOf(f) + adjustmentNetOf(f);

/**
 * Solde calculé à un instant : `to` exclu (null = solde actuel). Retourne null si la caisse n'est pas initialisée.
 * Avant la date d'initialisation il n'y a pas de solde défini (null).
 */
export async function computeBalance(
  db: Db,
  at: Date | null = null,
  sessionId?: string,
): Promise<{ balance: bigint; initialization: InitializationDto } | null> {
  const sid = await resolveSessionId(db, sessionId);
  const init = await getCurrentInitialization(db, sid);
  if (!init) return null;
  if (at && at.getTime() <= init.effectiveAt.getTime())
    return { balance: BigInt(init.amount.toFixed(0)), initialization: toInitializationDto(init) };
  const flows = await computeFlows(db, init.effectiveAt, at, sid);
  return { balance: BigInt(init.amount.toFixed(0)) + netOf(flows), initialization: toInitializationDto(init) };
}

// ------------------------------------------------------------------------------------------------------------- résumé

export interface CategoryShare {
  /** `category` = catégorie d'opérations collectives ; `players` = argent dépensé pour les joueurs (finances individuelles). */
  kind: 'category' | 'players' | 'contributions';
  categoryId: string | null;
  name: string;
  amount: string;
  count: number;
  /** Part du total en pour mille (entier ; 1000 = 100 %). */
  sharePermille: number;
}

export interface SeriesPoint {
  /** Jour (AAAA-MM-JJ, fuseau du clan) de début du pas. */
  date: string;
  in: string;
  out: string;
  /** Solde calculé à la fin du pas. */
  balance: string;
  /** Point de départ de la période (solde d'ouverture). */
  opening?: boolean;
}

export interface TreasurySummary {
  initialized: boolean;
  initialization: InitializationDto | null;
  /** Solde calculé ACTUEL (tous mouvements comptés jusqu'à maintenant), null si non initialisée. */
  balance: string | null;
  period: { kind: string; from: string | null; to: string | null };
  /** Faux si la période se termine avant l'initialisation (rien n'est compté). */
  periodApplicable: boolean;
  openingBalance: string | null;
  closingBalance: string | null;
  totals: {
    income: string;
    expense: string;
    net: string;
    incomeCount: number;
    expenseCount: number;
    adjustmentNet: string;
    adjustmentCount: number;
  };
  breakdown: Record<
    'playerContributions' | 'collectiveIncome' | 'playerExpenses' | 'collectiveExpense' | 'adjustmentsIn' | 'adjustmentsOut',
    { amount: string; count: number }
  >;
  expensesByCategory: CategoryShare[];
  incomesByCategory: CategoryShare[];
  granularity: 'day' | 'week' | 'month';
  series: SeriesPoint[];
  /** Opérations actives datées avant l'initialisation : visibles dans l'historique mais NON comptées. */
  excludedBeforeInitialization: { contributions: number; entries: number };
}

const FAR_FUTURE = new Date('9999-01-01T00:00:00.000Z');

export function parisDay(d: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: CLAN_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Début de pas (AAAA-MM-JJ) d'un jour selon la granularité (semaine = lundi, mois = le 1er). */
export function bucketStart(day: string, g: 'day' | 'week' | 'month'): string {
  if (g === 'day') return day;
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  if (g === 'month') return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}

export function granularityFor(days: number): 'day' | 'week' | 'month' {
  return days <= 62 ? 'day' : days <= 400 ? 'week' : 'month';
}

function shares(
  rows: { kind: CategoryShare['kind']; categoryId: string | null; name: string; amount: bigint; count: number }[],
): CategoryShare[] {
  const total = rows.reduce((s, r) => s + r.amount, 0n);
  return rows
    .filter((r) => r.amount > 0n || r.count > 0)
    .sort((a, b) => (a.amount === b.amount ? a.name.localeCompare(b.name, 'fr') : a.amount > b.amount ? -1 : 1))
    .map((r) => ({
      kind: r.kind,
      categoryId: r.categoryId,
      name: r.name,
      amount: r.amount.toString(),
      count: r.count,
      sharePermille: total > 0n ? Number((r.amount * 1000n) / total) : 0,
    }));
}

async function byCategory(db: Db, sid: string, from: Date, to: Date | null, kind: 'INCOME' | 'EXPENSE') {
  const [groups, cats] = await Promise.all([
    db.treasuryEntry.groupBy({
      by: ['categoryId'],
      where: { sessionId: sid, status: 'ACTIVE', kind, occurredAt: dateRange(from, to) },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    db.treasuryCategory.findMany({ select: { id: true, name: true } }),
  ]);
  const names = new Map(cats.map((c) => [c.id, c.name]));
  return groups.map((g) => ({
    kind: 'category' as const,
    categoryId: g.categoryId,
    name: g.categoryId ? (names.get(g.categoryId) ?? 'Catégorie inconnue') : 'Sans catégorie',
    amount: big(g._sum.amount),
    count: g._count._all,
  }));
}

/** Mouvements quotidiens comptés sur [from, to[ (somme des entrées et des sorties par jour du fuseau du clan). */
async function dailyMovements(db: Db, sid: string, from: Date, to: Date | null): Promise<{ day: string; inc: bigint; out: bigint }[]> {
  const hi = to ?? FAR_FUTURE;
  const rows = await db.$queryRaw<{ day: string; inc: string; outv: string }[]>(Prisma.sql`
    SELECT day, SUM(inc)::text AS inc, SUM(outv)::text AS outv FROM (
      SELECT to_char("contributedAt" AT TIME ZONE ${CLAN_TIMEZONE}, 'YYYY-MM-DD') AS day,
             CASE WHEN "kind" = 'CONTRIBUTION' THEN "amount" ELSE 0 END AS inc,
             CASE WHEN "kind" = 'EXPENSE' THEN "amount" ELSE 0 END AS outv
        FROM "Contribution" WHERE "sessionId" = ${sid} AND "status" = 'ACTIVE' AND "contributedAt" >= ${from} AND "contributedAt" < ${hi}
      UNION ALL
      SELECT to_char("occurredAt" AT TIME ZONE ${CLAN_TIMEZONE}, 'YYYY-MM-DD') AS day,
             CASE WHEN "direction" = 'IN' THEN "amount" ELSE 0 END AS inc,
             CASE WHEN "direction" = 'OUT' THEN "amount" ELSE 0 END AS outv
        FROM "TreasuryEntry" WHERE "sessionId" = ${sid} AND "status" = 'ACTIVE' AND "occurredAt" >= ${from} AND "occurredAt" < ${hi}
    ) m GROUP BY day ORDER BY day`);
  return rows.map((r) => ({ day: r.day, inc: BigInt(r.inc), out: BigInt(r.outv) }));
}

export async function getTreasurySummary(db: Db, p: { period: ResolvedPeriod; now: Date; sessionId?: string }): Promise<TreasurySummary> {
  const sid = await resolveSessionId(db, p.sessionId);
  const init = await getCurrentInitialization(db, sid);
  const empty: TreasurySummary = {
    initialized: false,
    initialization: null,
    balance: null,
    period: { kind: p.period.kind, from: p.period.from?.toISOString() ?? null, to: p.period.to?.toISOString() ?? null },
    periodApplicable: false,
    openingBalance: null,
    closingBalance: null,
    totals: { income: '0', expense: '0', net: '0', incomeCount: 0, expenseCount: 0, adjustmentNet: '0', adjustmentCount: 0 },
    breakdown: {
      playerContributions: { amount: '0', count: 0 },
      collectiveIncome: { amount: '0', count: 0 },
      playerExpenses: { amount: '0', count: 0 },
      collectiveExpense: { amount: '0', count: 0 },
      adjustmentsIn: { amount: '0', count: 0 },
      adjustmentsOut: { amount: '0', count: 0 },
    },
    expensesByCategory: [],
    incomesByCategory: [],
    granularity: 'day',
    series: [],
    excludedBeforeInitialization: { contributions: 0, entries: 0 },
  };
  if (!init) return empty;

  const initAmount = BigInt(init.amount.toFixed(0));
  const initAt = init.effectiveAt;
  const excluded = {
    contributions: await db.contribution.count({ where: { sessionId: sid, status: 'ACTIVE', contributedAt: { lt: initAt } } }),
    entries: await db.treasuryEntry.count({ where: { sessionId: sid, status: 'ACTIVE', occurredAt: { lt: initAt } } }),
  };
  const current = initAmount + netOf(await computeFlows(db, initAt, null, sid));
  const base: TreasurySummary = {
    ...empty,
    initialized: true,
    initialization: toInitializationDto(init),
    balance: current.toString(),
    excludedBeforeInitialization: excluded,
  };

  const from = p.period.from && p.period.from.getTime() > initAt.getTime() ? p.period.from : initAt;
  const to = p.period.to;
  if (to && to.getTime() <= initAt.getTime()) return base; // période antérieure à l'initialisation : rien n'est compté

  const [flows, opening, closing, expCats, incCats, daily] = await Promise.all([
    computeFlows(db, from, to, sid),
    from.getTime() === initAt.getTime()
      ? Promise.resolve(initAmount)
      : computeFlows(db, initAt, from, sid).then((f) => initAmount + netOf(f)),
    to ? computeFlows(db, initAt, to, sid).then((f) => initAmount + netOf(f)) : Promise.resolve(current),
    byCategory(db, sid, from, to, 'EXPENSE'),
    byCategory(db, sid, from, to, 'INCOME'),
    dailyMovements(db, sid, from, to),
  ]);

  const rangeEnd = to ?? p.now;
  const days = Math.max(1, Math.ceil((rangeEnd.getTime() - from.getTime()) / 86_400_000));
  const granularity = granularityFor(days);
  const buckets = new Map<string, { inc: bigint; out: bigint }>();
  for (const d of daily) {
    const k = bucketStart(d.day, granularity);
    const b = buckets.get(k) ?? { inc: 0n, out: 0n };
    b.inc += d.inc;
    b.out += d.out;
    buckets.set(k, b);
  }
  const series: SeriesPoint[] = [{ date: parisDay(from), in: '0', out: '0', balance: opening.toString(), opening: true }];
  let running = opening;
  for (const k of [...buckets.keys()].sort()) {
    const b = buckets.get(k)!;
    running += b.inc - b.out;
    series.push({ date: k, in: b.inc.toString(), out: b.out.toString(), balance: running.toString() });
  }

  const amt = (a: bigint, c: number) => ({ amount: a.toString(), count: c });
  return {
    ...base,
    periodApplicable: true,
    openingBalance: opening.toString(),
    closingBalance: closing.toString(),
    totals: {
      income: incomeOf(flows).toString(),
      expense: expenseOf(flows).toString(),
      net: netOf(flows).toString(),
      incomeCount: flows.contribInCount + flows.collectiveInCount,
      expenseCount: flows.playerOutCount + flows.collectiveOutCount,
      adjustmentNet: adjustmentNetOf(flows).toString(),
      adjustmentCount: flows.adjInCount + flows.adjOutCount,
    },
    breakdown: {
      playerContributions: amt(flows.contribIn, flows.contribInCount),
      collectiveIncome: amt(flows.collectiveIn, flows.collectiveInCount),
      playerExpenses: amt(flows.playerOut, flows.playerOutCount),
      collectiveExpense: amt(flows.collectiveOut, flows.collectiveOutCount),
      adjustmentsIn: amt(flows.adjIn, flows.adjInCount),
      adjustmentsOut: amt(flows.adjOut, flows.adjOutCount),
    },
    expensesByCategory: shares([
      ...expCats,
      { kind: 'players', categoryId: null, name: 'Argent dépensé pour les joueurs', amount: flows.playerOut, count: flows.playerOutCount },
    ]),
    incomesByCategory: shares([
      ...incCats,
      {
        kind: 'contributions',
        categoryId: null,
        name: 'Argent rapporté par les joueurs',
        amount: flows.contribIn,
        count: flows.contribInCount,
      },
    ]),
    granularity,
    series,
  };
}
