import type { PrismaClient } from '@robrun/db';
import { getIntel, peekIntel, type IntelDeps, type IntelResult } from './cache';
import { MAX_PAGES, TTL } from './constants';
import { fetchServersPage } from './providers';
import type { FetchLike } from './http';
import type { ServersPage } from './schemas';

/** Clé de cache d'une page de la liste des serveurs (région/type validés par `serversUrl` avant tout appel). */
export const serversKey = (region: string, type: string, page: number) => `mf:servers:${region}:${type}:${page}`;

export const loadServersPage = (
  deps: IntelDeps,
  region: string,
  type: string,
  page: number,
  f?: FetchLike,
  page1TtlMs: number = TTL.serversPage1,
): Promise<IntelResult<ServersPage>> =>
  getIntel(deps, {
    cacheKey: serversKey(region, type, page),
    provider: 'metaforge',
    ttlMs: page === 1 ? page1TtlMs : TTL.serversPage,
    fetch: () => fetchServersPage(region, type, page, f),
  });

const DAY = 86_400_000;

/**
 * Enregistre les serveurs d'une page : nouveaux (première vue), mises à jour et serveurs fermés (liste `closed` de la région).
 * Les premiers relevés ne sont jamais présentés comme « ouvertures » : l'annonce exige un serveur démarré récemment (voir `recentlyOpened`).
 */
export async function recordServersPage(prisma: PrismaClient, page: ServersPage, now: Date): Promise<void> {
  const region = page.region.id;
  const type = page.type;
  for (const s of page.servers) {
    const startedAt = s.startTs ? new Date(s.startTs) : null;
    await prisma.intelServer.upsert({
      where: { region_serverId: { region, serverId: s.id } },
      create: {
        region,
        serverId: s.id,
        name: s.name,
        type,
        startedAt,
        firstSeenAt: now,
        lastSeenAt: now,
        peak: s.peak,
        occupancy: s.occupancy,
        wipes: s.wipes,
        scheduled: s.scheduled,
      },
      update: {
        name: s.name,
        type,
        startedAt,
        lastSeenAt: now,
        peak: s.peak,
        occupancy: s.occupancy,
        wipes: s.wipes,
        scheduled: s.scheduled,
        closedAt: null,
      },
    });
  }
  for (const c of page.region.closed) {
    const lastSeen = new Date(c.lastSeen);
    await prisma.intelServer.upsert({
      where: { region_serverId: { region, serverId: c.id } },
      create: {
        region,
        serverId: c.id,
        name: c.name,
        type,
        startedAt: new Date(c.startTs),
        firstSeenAt: now,
        lastSeenAt: lastSeen,
        closedAt: lastSeen,
        peak: c.peak,
      },
      update: { closedAt: lastSeen, peak: c.peak, startedAt: new Date(c.startTs) },
    });
  }
}

export interface ServerFilters {
  region?: string | undefined;
  type?: string | undefined;
  q?: string | undefined;
  /** Niveau d'affluence minimal / exact (échelle MetaForge). */
  occupancy?: number | undefined;
  state?: 'open' | 'closed' | undefined;
  page: number;
  pageSize: number;
}
export interface ServerRow {
  region: string;
  serverId: number;
  name: string;
  type: string;
  startedAt: Date | null;
  firstSeenAt: Date;
  closedAt: Date | null;
  peak: number;
  occupancy: number;
  wipes: number;
  scheduled: boolean;
}

export async function listServers(prisma: PrismaClient, f: ServerFilters): Promise<{ rows: ServerRow[]; total: number }> {
  const where = {
    ...(f.region ? { region: f.region } : {}),
    ...(f.type ? { type: f.type } : {}),
    ...(f.q ? { name: { contains: f.q.slice(0, 40), mode: 'insensitive' as const } } : {}),
    ...(f.occupancy !== undefined ? { occupancy: f.occupancy } : {}),
    ...(f.state === 'open' ? { closedAt: null } : f.state === 'closed' ? { closedAt: { not: null } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.intelServer.count({ where }),
    prisma.intelServer.findMany({
      where,
      orderBy: [{ closedAt: { sort: 'asc', nulls: 'first' } }, { startedAt: { sort: 'desc', nulls: 'last' } }, { serverId: 'asc' }],
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      select: {
        region: true,
        serverId: true,
        name: true,
        type: true,
        startedAt: true,
        firstSeenAt: true,
        closedAt: true,
        peak: true,
        occupancy: true,
        wipes: true,
        scheduled: true,
      },
    }),
  ]);
  return { rows, total };
}

/**
 * Exploration progressive de la liste (bot, une minute sur deux) : page 1 de chaque région et type, puis les pages suivantes,
 * en s'arrêtant après `maxFetches` appels réseau. Le quota partagé et le cache limitent de toute façon le débit.
 */
export async function refreshServerList(
  deps: IntelDeps,
  maxFetches: number,
  f?: FetchLike,
  page1TtlMs: number = TTL.serversPage1,
): Promise<{ fetched: number; ok: boolean }> {
  let fetched = 0;
  let ok = true;
  const first = await loadServersPage(deps, 'eu', 'first-timers', 1, f, page1TtlMs).catch(() => null);
  if (first?.fetched) fetched += 1;
  const seed = first?.data ?? null;
  if (!seed) return { fetched, ok: false };
  if (first?.fetched) await recordServersPage(deps.prisma, seed, deps.now());
  const regions = seed.regions.map((r) => r.id);
  const types = seed.types.map((t) => t.id);
  for (const region of regions) {
    for (const type of types) {
      let pages = 1;
      for (let page = 1; page <= Math.min(pages, MAX_PAGES); page += 1) {
        if (fetched >= maxFetches) return { fetched, ok };
        const res = await loadServersPage(deps, region, type, page, f, page1TtlMs);
        if (res.fetched) {
          fetched += 1;
          if (res.data) await recordServersPage(deps.prisma, res.data, deps.now());
        }
        if (res.status === 'unavailable') {
          ok = false;
          break;
        }
        pages = res.data?.pages ?? 1;
      }
    }
  }
  return { fetched, ok };
}

/** Régions, types et horaire planifié du dernier relevé (cache, sans appel réseau). */
export async function peekServerSummary(deps: IntelDeps): Promise<IntelResult<ServersPage>> {
  return peekIntel<ServersPage>(deps, serversKey('eu', 'first-timers', 1), TTL.serversPage1);
}

/** Serveurs ouverts récemment (démarrés depuis moins de `hours` heures) et vus depuis `since` : candidats à l'annonce d'ouverture. */
export async function recentlyOpened(prisma: PrismaClient, since: Date, now: Date, hours: number, limit: number): Promise<ServerRow[]> {
  return prisma.intelServer.findMany({
    where: { closedAt: null, firstSeenAt: { gte: since }, startedAt: { gte: new Date(now.getTime() - hours * 3_600_000) } },
    orderBy: { startedAt: 'desc' },
    take: limit,
    select: {
      region: true,
      serverId: true,
      name: true,
      type: true,
      startedAt: true,
      firstSeenAt: true,
      closedAt: true,
      peak: true,
      occupancy: true,
      wipes: true,
      scheduled: true,
    },
  });
}

/**
 * ESTIMATION de la durée de vie d'un serveur : médiane (et quartiles) des durées observées des serveurs déjà fermés de la région.
 * Ce n'est PAS une date annoncée par le jeu ni par MetaForge : elle sert de repère et reste toujours présentée comme estimation.
 */
export interface WipeEstimate {
  basedOn: number;
  medianDays: number;
  earliest: Date;
  likely: Date;
  latest: Date;
}
export async function estimateWipe(prisma: PrismaClient, region: string, startedAt: Date | null): Promise<WipeEstimate | null> {
  if (!startedAt) return null;
  const closed = await prisma.intelServer.findMany({
    where: { region, closedAt: { not: null }, startedAt: { not: null } },
    orderBy: { closedAt: 'desc' },
    take: 60,
    select: { startedAt: true, closedAt: true },
  });
  const spans = closed
    .map((c) => c.closedAt!.getTime() - c.startedAt!.getTime())
    .filter((ms) => ms > DAY && ms < 60 * DAY)
    .sort((a, b) => a - b);
  if (spans.length < 5) return null;
  const q = (p: number) => spans[Math.min(spans.length - 1, Math.floor(p * (spans.length - 1)))]!;
  const at = (ms: number) => new Date(startedAt.getTime() + ms);
  return {
    basedOn: spans.length,
    medianDays: Math.round((q(0.5) / DAY) * 10) / 10,
    earliest: at(q(0.1)),
    likely: at(q(0.5)),
    latest: at(q(0.9)),
  };
}
