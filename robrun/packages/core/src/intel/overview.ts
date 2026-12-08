import { peekIntel, type IntelDeps, type IntelStatus } from './cache';
import { TTL, type IntelError, type Provider } from './constants';
import {
  getClanServer,
  listSamples,
  loadSteamNews,
  loadSteamPlayers,
  type ClanServerView,
  type NewsItem,
  type PlayersNow,
} from './service';
import { peekServerSummary } from './servers';
import type { SamplePoint } from './samples';

/** Étiquette de provenance affichée avec chaque bloc : source, date d'actualisation, état (à jour, périmé, indisponible). */
export interface SourceInfo {
  provider: Provider;
  status: IntelStatus;
  fetchedAt: Date | null;
  error: IntelError | null;
}

export interface Overview {
  players: { now: number | null; change24h: number | null; peak24h: number | null; source: SourceInfo };
  servers: {
    regions: { id: string; name: string; count: number; nextOpeningAt: number | null }[];
    types: { id: string; name: string; count: number }[];
    source: SourceInfo;
  };
  news: { items: NewsItem[]; source: SourceInfo };
  clan: ClanServerView | null;
  history: { players: SamplePoint[] };
}

const info = (provider: Provider, r: { status: IntelStatus; fetchedAt: Date | null; error: IntelError | null }): SourceInfo => ({
  provider,
  status: r.status,
  fetchedAt: r.fetchedAt,
  error: r.error,
});

/**
 * Vue d'ensemble (site). `live` = autoriser un appel au fournisseur quand la donnée est périmée (le cache partagé et le quota s'appliquent) ;
 * sinon lecture du cache seule (tableau de bord : jamais d'appel réseau).
 */
export async function buildOverview(deps: IntelDeps, opts: { live: boolean; newsCount?: number } = { live: true }): Promise<Overview> {
  const now = deps.now();
  const playersRes = opts.live ? await loadSteamPlayers(deps) : await peekIntel<PlayersNow>(deps, 'steam:players', TTL.steamPlayers);
  const newsRes = opts.live ? await loadSteamNews(deps) : await peekIntel<NewsItem[]>(deps, 'steam:news', TTL.steamNews);
  const serversRes = await peekServerSummary(deps);
  const day = 24 * 3_600_000;
  const week = await listSamples(deps.prisma, 'steam', 7 * day, 3_600_000, now);
  const last24 = week.filter((p) => p.at.getTime() >= now.getTime() - day);
  const first = last24[0];
  const nowCount = playersRes.data?.count ?? null;
  return {
    players: {
      now: nowCount,
      change24h:
        nowCount !== null && first && first.players > 0 ? Math.round(((nowCount - first.players) / first.players) * 1000) / 10 : null,
      peak24h: last24.length ? Math.max(...last24.map((p) => p.players)) : null,
      source: info('steam', playersRes),
    },
    servers: {
      regions: serversRes.data?.regions.map((r) => ({ id: r.id, name: r.name, count: r.count, nextOpeningAt: r.nextScheduledTs })) ?? [],
      types: serversRes.data?.types ?? [],
      source: info('metaforge', serversRes),
    },
    news: { items: (newsRes.data ?? []).slice(0, opts.newsCount ?? 6), source: info('steam', newsRes) },
    clan: await getClanServer(deps.prisma),
    history: { players: week },
  };
}
