import type { PrismaClient } from '@robrun/db';

/** Compteurs agrégés par jour (UTC), fournisseur et modèle. Aucune donnée personnelle, aucun texte. */
export interface UsageDelta {
  requests: number;
  failures: number;
  cacheHits: number;
  tokensIn: number;
  tokensOut: number;
  costMicros: number;
}
export interface UsageRow extends UsageDelta {
  day: string;
  providerId: string;
  model: string;
}
export interface UsageTotals {
  requests: number;
  tokensIn: number;
  tokensOut: number;
  costMicros: number;
}
export interface UsageStore {
  add(day: string, providerId: string, model: string, delta: Partial<UsageDelta>): Promise<void>;
  /** Totaux de [fromDay, toDay] inclus ; providerId null = tous. */
  totals(providerId: string | null, fromDay: string, toDay: string): Promise<UsageTotals>;
  rows(fromDay: string, toDay: string): Promise<UsageRow[]>;
}

export const dayKey = (d: Date): string => d.toISOString().slice(0, 10);
export const monthStartKey = (d: Date): string => `${d.toISOString().slice(0, 7)}-01`;

export function createMemoryUsageStore(): UsageStore {
  const map = new Map<string, UsageRow>();
  return {
    add(day, providerId, model, delta) {
      const k = `${day}|${providerId}|${model}`;
      const r = map.get(k) ?? { day, providerId, model, requests: 0, failures: 0, cacheHits: 0, tokensIn: 0, tokensOut: 0, costMicros: 0 };
      r.requests += delta.requests ?? 0;
      r.failures += delta.failures ?? 0;
      r.cacheHits += delta.cacheHits ?? 0;
      r.tokensIn += delta.tokensIn ?? 0;
      r.tokensOut += delta.tokensOut ?? 0;
      r.costMicros += delta.costMicros ?? 0;
      map.set(k, r);
      return Promise.resolve();
    },
    totals(providerId, fromDay, toDay) {
      const t: UsageTotals = { requests: 0, tokensIn: 0, tokensOut: 0, costMicros: 0 };
      for (const r of map.values()) {
        if (r.day < fromDay || r.day > toDay || (providerId !== null && r.providerId !== providerId)) continue;
        t.requests += r.requests;
        t.tokensIn += r.tokensIn;
        t.tokensOut += r.tokensOut;
        t.costMicros += r.costMicros;
      }
      return Promise.resolve(t);
    },
    rows(fromDay, toDay) {
      return Promise.resolve([...map.values()].filter((r) => r.day >= fromDay && r.day <= toDay).map((r) => ({ ...r })));
    },
  };
}

const dateOf = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

export function createPrismaUsageStore(prisma: PrismaClient): UsageStore {
  return {
    async add(day, providerId, model, d) {
      const inc = {
        requests: d.requests ?? 0,
        failures: d.failures ?? 0,
        cacheHits: d.cacheHits ?? 0,
        tokensIn: BigInt(Math.max(0, Math.floor(d.tokensIn ?? 0))),
        tokensOut: BigInt(Math.max(0, Math.floor(d.tokensOut ?? 0))),
        costMicros: BigInt(Math.max(0, Math.floor(d.costMicros ?? 0))),
      };
      await prisma.llmUsage.upsert({
        where: { day_providerId_model: { day: dateOf(day), providerId, model } },
        create: { day: dateOf(day), providerId, model, ...inc },
        update: {
          requests: { increment: inc.requests },
          failures: { increment: inc.failures },
          cacheHits: { increment: inc.cacheHits },
          tokensIn: { increment: inc.tokensIn },
          tokensOut: { increment: inc.tokensOut },
          costMicros: { increment: inc.costMicros },
        },
      });
    },
    async totals(providerId, fromDay, toDay) {
      const a = await prisma.llmUsage.aggregate({
        where: { day: { gte: dateOf(fromDay), lte: dateOf(toDay) }, ...(providerId ? { providerId } : {}) },
        _sum: { requests: true, tokensIn: true, tokensOut: true, costMicros: true },
      });
      return {
        requests: a._sum.requests ?? 0,
        tokensIn: Number(a._sum.tokensIn ?? 0n),
        tokensOut: Number(a._sum.tokensOut ?? 0n),
        costMicros: Number(a._sum.costMicros ?? 0n),
      };
    },
    async rows(fromDay, toDay) {
      const rows = await prisma.llmUsage.findMany({
        where: { day: { gte: dateOf(fromDay), lte: dateOf(toDay) } },
        orderBy: [{ day: 'desc' }, { providerId: 'asc' }],
        take: 2000,
      });
      return rows.map((r) => ({
        day: dayKey(r.day),
        providerId: r.providerId,
        model: r.model,
        requests: r.requests,
        failures: r.failures,
        cacheHits: r.cacheHits,
        tokensIn: Number(r.tokensIn),
        tokensOut: Number(r.tokensOut),
        costMicros: Number(r.costMicros),
      }));
    },
  };
}
