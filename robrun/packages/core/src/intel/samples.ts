import type { PrismaClient } from '@robrun/db';
import { INTEL_RETENTION, SAMPLE_BUCKET_MS } from './constants';

/** Mesure de fréquentation (une ligne par source et par tranche de 10 minutes : site et bot ne peuvent pas en doubler une). */
export async function recordSample(prisma: PrismaClient, source: string, players: number, now: Date): Promise<void> {
  const takenAt = new Date(Math.floor(now.getTime() / SAMPLE_BUCKET_MS) * SAMPLE_BUCKET_MS);
  await prisma.intelSample.upsert({ where: { source_takenAt: { source, takenAt } }, create: { source, takenAt, players }, update: {} });
}

export interface SamplePoint {
  at: Date;
  players: number;
}

/** Historique ré-échantillonné : moyenne par tranche (`bucketMs`) sur la période, du plus ancien au plus récent. */
export async function listSamples(
  prisma: PrismaClient,
  source: string,
  sinceMs: number,
  bucketMs: number,
  now: Date,
): Promise<SamplePoint[]> {
  const rows = await prisma.intelSample.findMany({
    where: { source, takenAt: { gte: new Date(now.getTime() - sinceMs) } },
    orderBy: { takenAt: 'asc' },
    select: { takenAt: true, players: true },
    take: 20_000,
  });
  const buckets = new Map<number, { sum: number; n: number }>();
  for (const r of rows) {
    const k = Math.floor(r.takenAt.getTime() / bucketMs) * bucketMs;
    const b = buckets.get(k) ?? { sum: 0, n: 0 };
    b.sum += r.players;
    b.n += 1;
    buckets.set(k, b);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([k, b]) => ({ at: new Date(k), players: Math.round(b.sum / b.n) }));
}

/** Purge opportuniste (bot) : mesures, serveurs fermés anciens, entrées de cache abandonnées. Aucune donnée de membre. */
export async function purgeIntel(prisma: PrismaClient, now: Date): Promise<{ samples: number; servers: number; cache: number }> {
  const day = 86_400_000;
  const samples = await prisma.intelSample.deleteMany({
    where: { takenAt: { lt: new Date(now.getTime() - INTEL_RETENTION.samplesDays * day) } },
  });
  // Le serveur du clan n'est jamais purgé tant qu'il est suivi.
  const clan = await prisma.clanServer.findUnique({ where: { id: 'clan' }, select: { region: true, serverId: true } });
  const servers = await prisma.intelServer.deleteMany({
    where: {
      closedAt: { lt: new Date(now.getTime() - INTEL_RETENTION.closedServersDays * day) },
      ...(clan ? { NOT: { region: clan.region, serverId: clan.serverId } } : {}),
    },
  });
  const cache =
    await prisma.$executeRaw`DELETE FROM "IntelCache" WHERE "fetchedAt" < ${new Date(now.getTime() - INTEL_RETENTION.cacheDays * day)} AND COALESCE("attemptAt", 'epoch') < ${new Date(now.getTime() - INTEL_RETENTION.cacheDays * day)} AND "key" LIKE 'mf:servers:%'`;
  return { samples: samples.count, servers: servers.count, cache };
}
