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
export interface ReserveLimits {
  dailyRequests: number;
  monthlyRequests: number;
  dailyTokens: number;
  monthlyTokens: number;
  /** Plafond de dépense du fournisseur (null = fournisseur gratuit, aucune dépense possible). */
  providerMonthlyMicros: number | null;
  globalMonthlyMicros: number;
}
export interface ReserveRequest {
  day: string;
  monthFrom: string;
  providerId: string;
  model: string;
  /** Réservation PESSIMISTE : jetons d'entrée estimés, jetons de sortie maximaux, coût du pire cas. */
  tokensIn: number;
  tokensOut: number;
  costMicros: number;
  limits: ReserveLimits;
}
export interface Reservation {
  day: string;
  providerId: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costMicros: number;
}
export type ReserveResult = { ok: true; reservation: Reservation } | { ok: false; reason: 'quota' | 'budget' };

/** Décision pure : réutilisée par les deux magasins pour que mémoire et base se comportent à l'identique. */
export function decideReserve(
  r: ReserveRequest,
  day: UsageTotals,
  month: UsageTotals,
  globalMonth: UsageTotals,
): 'ok' | 'quota' | 'budget' {
  const l = r.limits;
  if (l.dailyRequests <= 0 || l.monthlyRequests <= 0) return 'quota';
  if (day.requests + 1 > l.dailyRequests || month.requests + 1 > l.monthlyRequests) return 'quota';
  const addTok = r.tokensIn + r.tokensOut;
  if (l.dailyTokens > 0 && day.tokensIn + day.tokensOut + addTok > l.dailyTokens) return 'quota';
  if (l.monthlyTokens > 0 && month.tokensIn + month.tokensOut + addTok > l.monthlyTokens) return 'quota';
  if (r.costMicros > 0) {
    if (l.providerMonthlyMicros === null || month.costMicros + r.costMicros > l.providerMonthlyMicros) return 'budget';
    if (globalMonth.costMicros + r.costMicros > l.globalMonthlyMicros) return 'budget';
  }
  return 'ok';
}

export interface UsageStore {
  /**
   * RÉSERVATION ATOMIQUE : vérifie les quotas et plafonds ET inscrit la consommation pessimiste dans une seule opération indivisible
   * (verrou consultatif en base). Deux requêtes simultanées ne peuvent donc jamais dépasser un plafond.
   */
  reserve(req: ReserveRequest): Promise<ReserveResult>;
  /** Régularise : remplace la réservation par la consommation réelle (deltas signés) ; `failed` incrémente les échecs. */
  settle(res: Reservation, actual: { tokensIn: number; tokensOut: number; costMicros: number; failed: boolean }): Promise<void>;
  add(day: string, providerId: string, model: string, delta: Partial<UsageDelta>): Promise<void>;
  /** Totaux de [fromDay, toDay] inclus ; providerId null = tous. */
  totals(providerId: string | null, fromDay: string, toDay: string): Promise<UsageTotals>;
  rows(fromDay: string, toDay: string): Promise<UsageRow[]>;
}

export const dayKey = (d: Date): string => d.toISOString().slice(0, 10);
export const monthStartKey = (d: Date): string => `${d.toISOString().slice(0, 7)}-01`;

export function createMemoryUsageStore(): UsageStore {
  const map = new Map<string, UsageRow>();
  const addRow = (day: string, providerId: string, model: string, delta: Partial<UsageDelta>): void => {
    const k = `${day}|${providerId}|${model}`;
    const r = map.get(k) ?? { day, providerId, model, requests: 0, failures: 0, cacheHits: 0, tokensIn: 0, tokensOut: 0, costMicros: 0 };
    r.requests += delta.requests ?? 0;
    r.failures += delta.failures ?? 0;
    r.cacheHits += delta.cacheHits ?? 0;
    r.tokensIn += delta.tokensIn ?? 0;
    r.tokensOut += delta.tokensOut ?? 0;
    r.costMicros += delta.costMicros ?? 0;
    map.set(k, r);
  };
  const sum = (providerId: string | null, fromDay: string, toDay: string): UsageTotals => {
    const t: UsageTotals = { requests: 0, tokensIn: 0, tokensOut: 0, costMicros: 0 };
    for (const r of map.values()) {
      if (r.day < fromDay || r.day > toDay || (providerId !== null && r.providerId !== providerId)) continue;
      t.requests += r.requests;
      t.tokensIn += r.tokensIn;
      t.tokensOut += r.tokensOut;
      t.costMicros += r.costMicros;
    }
    return t;
  };
  return {
    // Section SYNCHRONE : aucune attente entre la vérification et l'inscription → atomique dans un processus.
    reserve(req) {
      const verdict = decideReserve(
        req,
        sum(req.providerId, req.day, req.day),
        sum(req.providerId, req.monthFrom, req.day),
        sum(null, req.monthFrom, req.day),
      );
      if (verdict !== 'ok') return Promise.resolve({ ok: false, reason: verdict });
      addRow(req.day, req.providerId, req.model, {
        requests: 1,
        tokensIn: req.tokensIn,
        tokensOut: req.tokensOut,
        costMicros: req.costMicros,
      });
      return Promise.resolve({
        ok: true,
        reservation: {
          day: req.day,
          providerId: req.providerId,
          model: req.model,
          tokensIn: req.tokensIn,
          tokensOut: req.tokensOut,
          costMicros: req.costMicros,
        },
      });
    },
    settle(res, a) {
      addRow(res.day, res.providerId, res.model, {
        failures: a.failed ? 1 : 0,
        tokensIn: a.tokensIn - res.tokensIn,
        tokensOut: a.tokensOut - res.tokensOut,
        costMicros: a.costMicros - res.costMicros,
      });
      return Promise.resolve();
    },
    add(day, providerId, model, delta) {
      addRow(day, providerId, model, delta);
      return Promise.resolve();
    },
    totals(providerId, fromDay, toDay) {
      return Promise.resolve(sum(providerId, fromDay, toDay));
    },
    rows(fromDay, toDay) {
      return Promise.resolve([...map.values()].filter((r) => r.day >= fromDay && r.day <= toDay).map((r) => ({ ...r })));
    },
  };
}

const dateOf = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

const LOCK_NAME = 'robrun_llm_budget';

export function createPrismaUsageStore(prisma: PrismaClient): UsageStore {
  type Db = Pick<PrismaClient, 'llmUsage'>;
  const totalsOf = async (db: Db, providerId: string | null, fromDay: string, toDay: string): Promise<UsageTotals> => {
    const a = await db.llmUsage.aggregate({
      where: { day: { gte: dateOf(fromDay), lte: dateOf(toDay) }, ...(providerId ? { providerId } : {}) },
      _sum: { requests: true, tokensIn: true, tokensOut: true, costMicros: true },
    });
    return {
      requests: a._sum.requests ?? 0,
      tokensIn: Number(a._sum.tokensIn ?? 0n),
      tokensOut: Number(a._sum.tokensOut ?? 0n),
      costMicros: Number(a._sum.costMicros ?? 0n),
    };
  };
  const bump = (db: Db, day: string, providerId: string, model: string, d: Partial<UsageDelta>) => {
    const inc = {
      requests: d.requests ?? 0,
      failures: d.failures ?? 0,
      cacheHits: d.cacheHits ?? 0,
      tokensIn: BigInt(Math.trunc(d.tokensIn ?? 0)),
      tokensOut: BigInt(Math.trunc(d.tokensOut ?? 0)),
      costMicros: BigInt(Math.trunc(d.costMicros ?? 0)),
    };
    return db.llmUsage.upsert({
      where: { day_providerId_model: { day: dateOf(day), providerId, model } },
      // INSERT ... ON CONFLICT : la contrainte CHECK s'applique au tuple proposé AVANT la résolution du conflit → valeurs de création
      // bornées à zéro (une régularisation négative ne concerne qu'une ligne déjà existante, créée par la réservation).
      create: {
        day: dateOf(day),
        providerId,
        model,
        requests: Math.max(0, inc.requests),
        failures: Math.max(0, inc.failures),
        cacheHits: Math.max(0, inc.cacheHits),
        tokensIn: inc.tokensIn > 0n ? inc.tokensIn : 0n,
        tokensOut: inc.tokensOut > 0n ? inc.tokensOut : 0n,
        costMicros: inc.costMicros > 0n ? inc.costMicros : 0n,
      },
      update: {
        requests: { increment: inc.requests },
        failures: { increment: inc.failures },
        cacheHits: { increment: inc.cacheHits },
        tokensIn: { increment: inc.tokensIn },
        tokensOut: { increment: inc.tokensOut },
        costMicros: { increment: inc.costMicros },
      },
    });
  };
  return {
    async reserve(req) {
      return prisma.$transaction(async (tx) => {
        // Verrou consultatif de transaction : sérialise TOUTES les réservations (toutes instances du site).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_NAME}))`;
        const verdict = decideReserve(
          req,
          await totalsOf(tx, req.providerId, req.day, req.day),
          await totalsOf(tx, req.providerId, req.monthFrom, req.day),
          await totalsOf(tx, null, req.monthFrom, req.day),
        );
        if (verdict !== 'ok') return { ok: false as const, reason: verdict };
        await bump(tx, req.day, req.providerId, req.model, {
          requests: 1,
          tokensIn: req.tokensIn,
          tokensOut: req.tokensOut,
          costMicros: req.costMicros,
        });
        return {
          ok: true as const,
          reservation: {
            day: req.day,
            providerId: req.providerId,
            model: req.model,
            tokensIn: req.tokensIn,
            tokensOut: req.tokensOut,
            costMicros: req.costMicros,
          },
        };
      });
    },
    async settle(res, a) {
      await bump(prisma, res.day, res.providerId, res.model, {
        failures: a.failed ? 1 : 0,
        tokensIn: a.tokensIn - res.tokensIn,
        tokensOut: a.tokensOut - res.tokensOut,
        costMicros: a.costMicros - res.costMicros,
      });
    },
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
