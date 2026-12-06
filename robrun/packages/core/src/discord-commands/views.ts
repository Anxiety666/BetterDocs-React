import { avatarUrl } from '../discord/snowflake';
import {
  getClanFinanceDashboard,
  getFinanceLeaderboard,
  type ClanFinanceDashboard,
  type FinanceLeaderboardPage,
  type RankingSort,
} from '../contributions/finance';
import { resolvePeriod, type PeriodKind } from '../contributions/period';
import { getMemberContributionView, type MemberContributionView, type TransactionKindName } from '../contributions/service';
import type { CommandActor, CommandEnv } from './authorize';
import { COMMANDS, type CommandName, type CommandSpec } from './catalog';
import { getCommandSettings } from './settings';

/**
 * Données des commandes de LECTURE. Ce sont les mêmes services que les routes du site ; chaque section n'est calculée que si
 * l'utilisateur détient la permission correspondante (comme `handleMemberContributions` et `handleClanFinance`).
 */

export interface PlayerIdentity {
  discordId: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  robPseudo: string | null;
  inGuild: boolean;
}

export async function findPlayer(env: CommandEnv, discordId: string): Promise<PlayerIdentity | null> {
  const u = await env.prisma.user.findUnique({ where: { discordId } });
  if (!u) return null;
  return {
    discordId: u.discordId,
    displayName: u.globalName?.trim() ? u.globalName.trim() : u.username,
    username: u.username,
    avatarUrl: avatarUrl(u.discordId, u.avatar, 128),
    robPseudo: u.robPseudo,
    inGuild: u.inGuild,
  };
}

export type ProfileData = { player: PlayerIdentity; view: MemberContributionView } | { notFound: true };

export async function profileData(env: CommandEnv, actor: CommandActor, targetDiscordId: string): Promise<ProfileData> {
  const player = await findPlayer(env, targetDiscordId);
  if (!player) return { notFound: true };
  const view = await getMemberContributionView(env.prisma, player.discordId, {
    summary: actor.permissions.has('contributions.view'),
    rank: actor.permissions.has('contributions.leaderboard.view'),
    history: false,
  });
  return { player, view };
}

export const BOARD_PAGE_SIZE = 10;
export const HISTORY_PAGE_SIZE = 8;

export type DiscordPeriod = Extract<PeriodKind, 'today' | 'week' | 'month' | 'all'>;

export async function leaderboardData(
  env: CommandEnv,
  p: { sort: RankingSort; period: DiscordPeriod; page: number },
): Promise<FinanceLeaderboardPage> {
  const period = resolvePeriod({ kind: p.period, now: env.now() });
  if (!period.ok) throw new Error(period.message); // jamais atteint : périodes fixes
  return getFinanceLeaderboard(env.prisma, { period: period.period, sort: p.sort, page: p.page, pageSize: BOARD_PAGE_SIZE });
}

export async function financesData(env: CommandEnv, actor: CommandActor, p: { period: DiscordPeriod }): Promise<ClanFinanceDashboard> {
  const period = resolvePeriod({ kind: p.period, now: env.now() });
  if (!period.ok) throw new Error(period.message);
  return getClanFinanceDashboard(env.prisma, {
    period: period.period,
    withRankings: actor.permissions.has('contributions.leaderboard.view'),
  });
}

export type HistoryData = { player: PlayerIdentity; history: NonNullable<MemberContributionView['history']> } | { notFound: true };

export async function historyData(
  env: CommandEnv,
  p: { targetDiscordId: string; kind: 'all' | TransactionKindName; page: number },
): Promise<HistoryData> {
  const player = await findPlayer(env, p.targetDiscordId);
  if (!player) return { notFound: true };
  const view = await getMemberContributionView(env.prisma, player.discordId, {
    summary: false,
    rank: false,
    history: { page: p.page, pageSize: HISTORY_PAGE_SIZE, kind: p.kind },
  });
  return { player, history: view.history! };
}

export interface HelpEntry {
  spec: CommandSpec;
  available: boolean;
}

/** Commandes accessibles à l'utilisateur d'après ses permissions ACTUELLES (celles des commandes désactivées sont écartées). */
export async function helpData(env: CommandEnv, actor: CommandActor): Promise<{ entries: HelpEntry[]; hiddenCount: number }> {
  const settings = await getCommandSettings(env.prisma);
  const entries: HelpEntry[] = [];
  let hiddenCount = 0;
  for (const spec of COMMANDS) {
    if (!settings[spec.name].enabled) continue;
    const ok = spec.required.every((k) => actor.permissions.has(k));
    if (ok) entries.push({ spec, available: true });
    else hiddenCount++;
  }
  return { entries, hiddenCount };
}

/** L'utilisateur peut-il ouvrir le site (même permission que la page d'accueil privée) ? */
export function canOpenSite(actor: CommandActor): boolean {
  return actor.permissions.has('dashboard.view');
}

export type { CommandName };
