import { resolveSessionId } from '../sessions/active';
import { Prisma, type PrismaClient } from '@robrun/db';
import { avatarUrl } from '../discord/snowflake';
import type { ResolvedPeriod } from './period';

/**
 * Comptabilité individuelle : « argent rapporté » (contributions) et « argent dépensé » (dépenses du clan pour le joueur).
 * Tous les montants sont des ENTIERS exacts (chaînes dans les DTO, BigInt dans les calculs : jamais de flottant). Les chiffres
 * ne sont qu'un reflet des transactions saisies : ce n'est ni le solde réel de la caisse du clan, ni une mesure de l'activité.
 */

export const RANKING_SORTS = ['ratio', 'net', 'earned', 'spent', 'count'] as const;
export type RankingSort = (typeof RANKING_SORTS)[number];

/** `unclassified` : aucune transaction active ; `infinite` : rapporté > 0 sans aucune dépense ; `finite` : ratio défini (0 inclus). */
export type RatioKind = 'unclassified' | 'infinite' | 'finite';
/** Bilan : rentable (net > 0), équilibré (net = 0 avec des transactions), déficitaire (net < 0), non classé (aucune transaction). */
export type BalanceStatus = 'profitable' | 'balanced' | 'deficit' | 'unclassified';

export interface FinanceFigures {
  earned: string;
  spent: string;
  /** Bénéfice net = rapporté − dépensé (peut être négatif). */
  net: string;
  contributionCount: number;
  expenseCount: number;
  ratioKind: RatioKind;
  /** Ratio rapporté / dépensé en décimal exact à 4 chiffres (arrondi à la demi-unité supérieure) ; null si infini ou non classé. */
  ratio: string | null;
  status: BalanceStatus;
}

interface Raw {
  earned: bigint;
  spent: bigint;
  contributionCount: number;
  expenseCount: number;
}

const RATIO_SCALE = 10_000n;

/** Décimal exact « a/b » à 4 décimales (b > 0), arrondi à la demi-unité supérieure, sans aucun flottant. */
export function formatRatio(a: bigint, b: bigint): string {
  const scaled = (a * RATIO_SCALE * 2n + b) / (b * 2n);
  const int = scaled / RATIO_SCALE;
  const frac = (scaled % RATIO_SCALE).toString().padStart(4, '0');
  return `${int.toString()}.${frac}`;
}

/** Calcule les indicateurs d'un joueur. Aucune division par zéro : les cas limites sont traités explicitement. */
export function computeFinance(raw: Raw): FinanceFigures {
  const { earned, spent } = raw;
  const net = earned - spent;
  const classified = raw.contributionCount + raw.expenseCount > 0;
  let ratioKind: RatioKind;
  let ratio: string | null;
  if (!classified) {
    ratioKind = 'unclassified';
    ratio = null;
  } else if (spent === 0n) {
    // Rapporté positif et aucune dépense : ratio infini (jamais de division).
    ratioKind = 'infinite';
    ratio = null;
  } else {
    ratioKind = 'finite';
    ratio = formatRatio(earned, spent); // rapporté 0 et dépenses > 0 : 0.0000 ; montants identiques : 1.0000
  }
  const status: BalanceStatus = !classified ? 'unclassified' : net > 0n ? 'profitable' : net < 0n ? 'deficit' : 'balanced';
  return {
    earned: earned.toString(),
    spent: spent.toString(),
    net: net.toString(),
    contributionCount: raw.contributionCount,
    expenseCount: raw.expenseCount,
    ratioKind,
    ratio,
    status,
  };
}

/** Ratio global du clan : mêmes règles que pour un joueur. */
export function computeClanRatio(earned: bigint, spent: bigint, anyTransaction: boolean): { kind: RatioKind; ratio: string | null } {
  const f = computeFinance({ earned, spent, contributionCount: anyTransaction ? 1 : 0, expenseCount: 0 });
  return { kind: f.ratioKind, ratio: f.ratio };
}

// ------------------------------------------------------------------------------------------------------------ classement

interface Player {
  did: string;
  raw: Raw;
  fig: FinanceFigures;
  last: Date | null;
}

const cmp = (a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0);

/** Ordre de la CLÉ de rang (descendant) : égalité = même rang. Pour `ratio` : ratio puis bénéfice net, comparés EXACTEMENT (produits croisés). */
function keyCompare(sort: RankingSort, a: Player, b: Player): number {
  const net = () => cmp(b.raw.earned - b.raw.spent, a.raw.earned - a.raw.spent);
  switch (sort) {
    case 'ratio': {
      const ai = a.fig.ratioKind === 'infinite';
      const bi = b.fig.ratioKind === 'infinite';
      if (ai !== bi) return ai ? -1 : 1; // les ratios infinis sont en tête
      if (!ai) {
        // a.earned / a.spent  vs  b.earned / b.spent  (dénominateurs > 0)
        const r = cmp(b.raw.earned * a.raw.spent, a.raw.earned * b.raw.spent);
        if (r !== 0) return r;
      }
      return net();
    }
    case 'net':
      return net();
    case 'earned':
      return cmp(b.raw.earned, a.raw.earned);
    case 'spent':
      return cmp(b.raw.spent, a.raw.spent);
    case 'count':
      return b.raw.contributionCount - a.raw.contributionCount;
  }
}

/** Ordre d'affichage : clé de rang, puis rapporté décroissant (l'ordre alphabétique d'entrée est conservé : tri stable). */
function displayCompare(sort: RankingSort, a: Player, b: Player): number {
  return keyCompare(sort, a, b) || cmp(b.raw.earned, a.raw.earned);
}

export function rankPlayers<T extends { raw: Raw; fig: FinanceFigures; did: string }>(
  players: T[],
  sort: RankingSort,
): { player: T; rank: number }[] {
  const sorted = [...players].sort((a, b) => displayCompare(sort, a as unknown as Player, b as unknown as Player));
  const out: { player: T; rank: number }[] = [];
  sorted.forEach((player, i) => {
    const prev = out[i - 1];
    const same = prev !== undefined && keyCompare(sort, prev.player as unknown as Player, player as unknown as Player) === 0;
    out.push({ player, rank: same ? prev.rank : i + 1 });
  });
  return out;
}

interface AggRow {
  did: string;
  earned: string;
  spent: string;
  cc: number;
  ec: number;
  last: Date | null;
}

function rangeSql(period: ResolvedPeriod) {
  const { from, to } = period;
  return Prisma.sql`${from ? Prisma.sql`AND c."contributedAt" >= ${from}` : Prisma.empty} ${to ? Prisma.sql`AND c."contributedAt" < ${to}` : Prisma.empty}`;
}

/** Une requête : agrégats EXACTS (NUMERIC) par joueur, transactions ACTIVES dont la DATE est dans la période (corrections déjà appliquées : jamais comptées deux fois). */
async function loadAggregates(prisma: PrismaClient, period: ResolvedPeriod, sessionId: string): Promise<Player[]> {
  const rows = await prisma.$queryRaw<AggRow[]>(Prisma.sql`
    SELECT c."memberDiscordId" AS did,
           COALESCE(SUM(c."amount") FILTER (WHERE c."kind" = 'CONTRIBUTION'), 0)::text AS earned,
           COALESCE(SUM(c."amount") FILTER (WHERE c."kind" = 'EXPENSE'), 0)::text AS spent,
           (COUNT(*) FILTER (WHERE c."kind" = 'CONTRIBUTION'))::int AS cc,
           (COUNT(*) FILTER (WHERE c."kind" = 'EXPENSE'))::int AS ec,
           MAX(c."contributedAt") AS last
    FROM "Contribution" c
    WHERE c."sessionId" = ${sessionId} AND c."status" = 'ACTIVE' ${rangeSql(period)}
    GROUP BY c."memberDiscordId"`);
  return rows.map((r) => {
    const raw: Raw = { earned: BigInt(r.earned), spent: BigInt(r.spent), contributionCount: r.cc, expenseCount: r.ec };
    return { did: r.did, raw, fig: computeFinance(raw), last: r.last };
  });
}

const EMPTY_RAW: Raw = { earned: 0n, spent: 0n, contributionCount: 0, expenseCount: 0 };

/** Indicateurs et rangs d'UN joueur (toute la période demandée), sans charger d'identités. */
export async function getMemberFinance(
  prisma: PrismaClient,
  discordId: string,
  period: ResolvedPeriod,
  sessionId?: string,
): Promise<{
  figures: FinanceFigures;
  ranks: Record<RankingSort, number | null>;
  lastExpense: { amount: string; contributedAt: string } | null;
}> {
  const sid = await resolveSessionId(prisma, sessionId);
  const all = await loadAggregates(prisma, period, sid);
  const mine = all.find((p) => p.did === discordId);
  const ranks = Object.fromEntries(
    RANKING_SORTS.map((s) => [s, mine ? (rankPlayers(all, s).find((r) => r.player.did === discordId)?.rank ?? null) : null]),
  ) as Record<RankingSort, number | null>;
  const lastExp = mine?.raw.expenseCount
    ? await prisma.contribution.findFirst({
        where: { sessionId: sid, memberDiscordId: discordId, kind: 'EXPENSE', status: 'ACTIVE' },
        orderBy: [{ contributedAt: 'desc' }, { id: 'desc' }],
        select: { amount: true, contributedAt: true },
      })
    : null;
  return {
    figures: mine?.fig ?? computeFinance(EMPTY_RAW),
    ranks,
    lastExpense: lastExp ? { amount: lastExp.amount.toFixed(0), contributedAt: lastExp.contributedAt.toISOString() } : null,
  };
}

export interface FinanceEntry extends FinanceFigures {
  rank: number;
  memberId: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  robPseudo: string | null;
  inGuild: boolean;
  lastTransactionAt: string | null;
}

export interface UnclassifiedEntry {
  memberId: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  robPseudo: string | null;
}

export interface ClanFinanceSummary {
  earned: string;
  spent: string;
  /** Rapporté − dépensé d'après les seules transactions saisies : PAS le solde réel de la caisse du clan. */
  net: string;
  ratioKind: RatioKind;
  ratio: string | null;
  contributionCount: number;
  expenseCount: number;
  profitable: number;
  balanced: number;
  deficit: number;
  unclassified: number;
}

export interface FinanceLeaderboardPage {
  sort: RankingSort;
  entries: FinanceEntry[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  unclassified: { total: number; entries: UnclassifiedEntry[] };
  summary: ClanFinanceSummary;
  period: { kind: ResolvedPeriod['kind']; from: string | null; to: string | null };
}

export const MAX_FINANCE_PAGE_SIZE = 100;
export const MAX_UNCLASSIFIED_LISTED = 100;

const nonEmpty = (v: string | null) => (v?.trim() ? v : null);
const norm = (s: string) => s.toLocaleLowerCase('fr');

function summarize(players: Player[], unclassified: number): ClanFinanceSummary {
  let earned = 0n;
  let spent = 0n;
  let cc = 0;
  let ec = 0;
  let profitable = 0;
  let balanced = 0;
  let deficit = 0;
  for (const p of players) {
    earned += p.raw.earned;
    spent += p.raw.spent;
    cc += p.raw.contributionCount;
    ec += p.raw.expenseCount;
    if (p.fig.status === 'profitable') profitable++;
    else if (p.fig.status === 'balanced') balanced++;
    else if (p.fig.status === 'deficit') deficit++;
  }
  const clan = computeClanRatio(earned, spent, cc + ec > 0);
  return {
    earned: earned.toString(),
    spent: spent.toString(),
    net: (earned - spent).toString(),
    ratioKind: clan.kind,
    ratio: clan.ratio,
    contributionCount: cc,
    expenseCount: ec,
    profitable,
    balanced,
    deficit,
    unclassified,
  };
}

/**
 * Classement de rentabilité (ou alternatif) sur une période. Le rang est calculé AVANT la recherche (chercher un joueur ne
 * change pas son rang) ; les joueurs sans aucune transaction sur la période sont listés SÉPARÉMENT (non classés).
 */
export async function getFinanceLeaderboard(
  prisma: PrismaClient,
  p: { period: ResolvedPeriod; sort: RankingSort; q?: string | undefined; page: number; pageSize: number; sessionId?: string },
): Promise<FinanceLeaderboardPage> {
  const players = await loadAggregates(prisma, p.period, await resolveSessionId(prisma, p.sessionId));
  const dids = players.map((x) => x.did);
  const users = await prisma.user.findMany({
    where: { OR: [{ inGuild: true }, { discordId: { in: dids } }] },
    select: { id: true, discordId: true, username: true, globalName: true, avatar: true, robPseudo: true, inGuild: true },
    orderBy: [{ username: 'asc' }, { id: 'asc' }],
  });
  const byDid = new Map(users.map((u) => [u.discordId, u]));
  // Ordre alphabétique d'entrée : le tri (stable) départage les ex æquo d'affichage de façon déterministe.
  const classified = players
    .filter((x) => byDid.has(x.did))
    .sort((a, b) => norm(byDid.get(a.did)!.username).localeCompare(norm(byDid.get(b.did)!.username)) || a.did.localeCompare(b.did));
  const ranked = rankPlayers(classified, p.sort);
  const classifiedSet = new Set(classified.map((x) => x.did));
  const q = p.q?.trim().toLocaleLowerCase('fr');
  const matches = (u: { username: string; globalName: string | null; robPseudo: string | null }) =>
    !q || [u.username, u.globalName, u.robPseudo].some((v) => v?.toLocaleLowerCase('fr').includes(q));

  const filtered = ranked.filter((r) => matches(byDid.get(r.player.did)!));
  const offset = (p.page - 1) * p.pageSize;
  const entries: FinanceEntry[] = filtered.slice(offset, offset + p.pageSize).map(({ player, rank }) => {
    const u = byDid.get(player.did)!;
    return {
      ...player.fig,
      rank,
      memberId: u.id,
      displayName: nonEmpty(u.globalName) ?? u.username,
      username: u.username,
      avatarUrl: avatarUrl(u.discordId, u.avatar, 64),
      robPseudo: u.robPseudo,
      inGuild: u.inGuild,
      lastTransactionAt: player.last?.toISOString() ?? null,
    };
  });

  const noTx = users.filter((u) => u.inGuild && !classifiedSet.has(u.discordId));
  const unclassifiedMatches = noTx.filter(matches);
  return {
    sort: p.sort,
    entries,
    total: filtered.length,
    page: p.page,
    pageSize: p.pageSize,
    pageCount: Math.max(1, Math.ceil(filtered.length / p.pageSize)),
    unclassified: {
      total: unclassifiedMatches.length,
      entries: unclassifiedMatches.slice(0, MAX_UNCLASSIFIED_LISTED).map((u) => ({
        memberId: u.id,
        displayName: nonEmpty(u.globalName) ?? u.username,
        username: u.username,
        avatarUrl: avatarUrl(u.discordId, u.avatar, 64),
        robPseudo: u.robPseudo,
      })),
    },
    summary: summarize(classified, noTx.length),
    period: { kind: p.period.kind, from: p.period.from?.toISOString() ?? null, to: p.period.to?.toISOString() ?? null },
  };
}

export interface ClanFinanceDashboard {
  summary: ClanFinanceSummary;
  /** Présents seulement si l'appelant peut voir les classements (sinon `null`, rien n'est calculé pour eux). */
  topContributors: FinanceEntry[] | null;
  topProfitability: FinanceEntry[] | null;
  period: FinanceLeaderboardPage['period'];
}

export const DASHBOARD_TOP = 5;

/** Tableau de bord financier du clan. Les classements (meilleurs contributeurs, rentabilité) ne sont calculés que si `withRankings`. */
export async function getClanFinanceDashboard(
  prisma: PrismaClient,
  p: { period: ResolvedPeriod; withRankings: boolean; sessionId?: string },
): Promise<ClanFinanceDashboard> {
  const base = { period: p.period, q: undefined, page: 1, pageSize: DASHBOARD_TOP, sessionId: await resolveSessionId(prisma, p.sessionId) };
  const profit = await getFinanceLeaderboard(prisma, { ...base, sort: 'ratio' });
  if (!p.withRankings) return { summary: profit.summary, topContributors: null, topProfitability: null, period: profit.period };
  const earned = await getFinanceLeaderboard(prisma, { ...base, sort: 'earned' });
  return {
    summary: profit.summary,
    topContributors: earned.entries.filter((e) => e.earned !== '0'),
    topProfitability: profit.entries,
    period: profit.period,
  };
}
