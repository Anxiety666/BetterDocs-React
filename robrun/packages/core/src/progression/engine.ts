import type { Db, Prisma, PrismaClient } from '@robrun/db';
import { runUserReconciledHooks } from './hooks';
import {
  METRICS,
  RARITY_RANK,
  RARITY_XP,
  TROPHIES,
  XP_RULES,
  isoWeekOf,
  periodWindow,
  type ChallengePeriod,
  type MetricKey,
  type Rarity,
  type XpRuleDef,
} from './catalog';
import { levelOf } from './curve';
import { completedTracks, lifetimeFacts, loadUserData, metricValue, validEvents, type Window } from './data';

/**
 * Moteur de progression : RÉCONCILIATION déterministe et idempotente du registre d'expérience avec les sources.
 * - Chaque attribution = (règle, source) identifiable ; un même couple n'est jamais crédité deux fois (index unique + verrou par membre).
 * - Une source invalidée (contribution annulée, présence retirée, opération annulée) entraîne une écriture inverse (REVERSAL), jamais un effacement.
 * - Aucune écriture dans les tables sources : la progression est indépendante du moteur financier.
 * - Un niveau, un trophée ou un titre n'attribue jamais de rôle Discord ni de permission.
 */
export interface ProgressionConfig {
  enabled: boolean;
  rankingsEnabled: boolean;
  seasonsEnabled: boolean;
  minAttendeesForXp: number;
  notifyChannelId: string | null;
  notifyLevelUps: boolean;
  notifyTrophies: boolean;
  notifyGoals: boolean;
  notifyMinLevel: number;
  notifyMinRarity: Rarity;
  disabledFeatures: ReadonlySet<string>;
  countingFrom: Date | null;
  lastGlobalSyncAt: Date | null;
  historyLog: HistoryEntry[];
}
export interface HistoryEntry {
  batchId: string;
  from: string;
  previousFrom: string | null;
  at: string;
  by: string;
  undone?: boolean;
  /** Absent tant que la reprise est en cours ou interrompue (reprenable). */
  completedAt?: string;
}

export async function loadConfig(db: Db): Promise<ProgressionConfig> {
  const r = await db.progressionSettings.findUnique({ where: { id: 1 } });
  return {
    enabled: r?.enabled ?? false,
    rankingsEnabled: r?.rankingsEnabled ?? false,
    seasonsEnabled: r?.seasonsEnabled ?? false,
    minAttendeesForXp: r?.minAttendeesForXp ?? 3,
    notifyChannelId: r?.notifyChannelId ?? null,
    notifyLevelUps: r?.notifyLevelUps ?? false,
    notifyTrophies: r?.notifyTrophies ?? false,
    notifyGoals: r?.notifyGoals ?? false,
    notifyMinLevel: r?.notifyMinLevel ?? 5,
    notifyMinRarity: (r?.notifyMinRarity as Rarity | undefined) ?? 'EPIC',
    disabledFeatures: new Set(r?.disabledFeatures ?? []),
    countingFrom: r?.countingFrom ?? null,
    lastGlobalSyncAt: r?.lastGlobalSyncAt ?? null,
    historyLog: (r?.historyLog as unknown as HistoryEntry[] | undefined) ?? [],
  };
}

export interface EffectiveRule {
  def: XpRuleDef;
  points: number;
  weeklyCap: number | null;
  enabled: boolean;
}
export async function loadRules(db: Db): Promise<Map<string, EffectiveRule>> {
  const ov = new Map((await db.xpRuleOverride.findMany()).map((o) => [o.key, o]));
  return new Map(
    XP_RULES.map((def) => {
      const o = ov.get(def.key);
      return [def.key, { def, points: o?.points ?? def.points, weeklyCap: o?.weeklyCap ?? def.weeklyCap, enabled: o?.enabled ?? true }];
    }),
  );
}

export interface PlannedEvent {
  kind: 'AWARD' | 'REVERSAL';
  ruleKey: string;
  sourceRef: string;
  points: number;
}
export interface ProgressionReconcileResult {
  userId: string;
  awarded: number;
  reversed: number;
  xpDelta: number;
  xpTotal: number;
  levelBefore: number;
  level: number;
  trophiesAdded: { key: string; tier: number; rarity: Rarity }[];
  trophiesRevoked: { key: string; tier: number }[];
  planned: PlannedEvent[];
}

export class DryRun extends Error {
  constructor(readonly result: ProgressionReconcileResult) {
    super('dry-run');
  }
}

export interface ReconcileOptions {
  now?: Date;
  /** Reprise historique : date de départ du comptage (remplace celle des réglages) et identifiant de lot. */
  floorOverride?: Date | null;
  batchId?: string | null;
  /** Aucune annonce Discord (reprise historique). */
  silent?: boolean;
  /** Ignore l'interrupteur général (simulation d'une reprise avant activation). */
  force?: boolean;
  /** Simulation : tout est calculé puis annulé. */
  dryRun?: boolean;
}

interface Candidate {
  rule: string;
  ref: string;
  at: Date;
  points?: number;
}
const baseOf = (rule: string, ref: string): string => `${rule}|${ref}`;
const stripN = (ref: string): string => ref.replace(/~\d+$/, '');

type Tx = Prisma.TransactionClient;

/**
 * Nombre maximal de périodes passées reconstituées à chaque synchronisation (phase 13.3.1) : un membre absent 7, 30 ou 90 jours retrouve
 * TOUTES les récompenses de défis périodiques qu'il a méritées (reconstituées depuis les événements réellement enregistrés), pas seulement
 * la période précédente. L'attribution reste unique par (défi, période) : relancer ne crée jamais de doublon. Borné par le début du
 * comptage (`countingFrom`) : rien d'antérieur à l'activation n'est jamais rattrapé.
 */
export const CATCH_UP_PERIODS: Record<'DAILY' | 'WEEKLY' | 'MONTHLY', number> = { DAILY: 14, WEEKLY: 26, MONTHLY: 12 };

/** Période en cours puis périodes précédentes (de la plus récente à la plus ancienne), sans remonter avant `floor`. */
export function recentWindows(period: 'DAILY' | 'WEEKLY' | 'MONTHLY', now: Date, floor: Date | null) {
  const out: ReturnType<typeof periodWindow>[] = [];
  let w = periodWindow(period, now);
  for (let i = 0; i < CATCH_UP_PERIODS[period]; i++) {
    if (i > 0 && floor && w.end && w.end <= floor) break;
    out.push(w);
    if (!w.start) break;
    w = periodWindow(period, new Date(w.start.getTime() - 1));
  }
  return out;
}

async function seasonList(tx: Tx, cfg: ProgressionConfig) {
  if (!cfg.seasonsEnabled) return [];
  return tx.season.findMany({ where: { status: { in: ['ACTIVE', 'CLOSED'] } }, select: { id: true, startsAt: true, endsAt: true } });
}

/** Réconcilie UN membre dans la transaction `tx` (verrou par membre déjà pris). */
async function reconcileTx(
  tx: Tx,
  userId: string,
  cfg: ProgressionConfig,
  rules: Map<string, EffectiveRule>,
  now: Date,
  o: ReconcileOptions,
): Promise<ProgressionReconcileResult | null> {
  const raw = await loadUserData(tx, userId, now);
  if (!raw) return null;
  const floor = o.floorOverride !== undefined ? o.floorOverride : cfg.countingFrom;
  const win: Window = { from: floor, to: null };
  const min = cfg.minAttendeesForXp;
  const seasons = await seasonList(tx, cfg);
  const seasonFor = (at: Date): string | null => seasons.find((s) => s.startsAt <= at && (!s.endsAt || at < s.endsAt))?.id ?? null;

  const ledger = await tx.xpEvent.findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  const reversalOf = new Map(ledger.filter((e) => e.kind === 'REVERSAL' && e.reversesId).map((e) => [e.reversesId!, e]));
  interface State {
    n: number;
    latest: (typeof ledger)[number];
    active: boolean;
    adminBlocked: boolean;
  }
  const state = new Map<string, State>();
  for (const e of ledger) {
    if (e.kind !== 'AWARD') continue;
    const b = baseOf(e.ruleKey, stripN(e.sourceRef));
    const rev = reversalOf.get(e.id);
    state.set(b, { n: (state.get(b)?.n ?? 0) + 1, latest: e, active: !rev, adminBlocked: !!rev && rev.actorDiscordId !== null });
  }
  const weekSum = new Map<string, number>();
  const weekCount = new Map<string, number>();
  for (const s of state.values()) {
    if (!s.active) continue;
    const k = `${s.latest.ruleKey}|${isoWeekOf(s.latest.occurredAt).key}`;
    weekSum.set(k, (weekSum.get(k) ?? 0) + s.latest.points);
    weekCount.set(k, (weekCount.get(k) ?? 0) + 1);
  }

  // ---- candidats (sources réellement présentes) ----
  const cands: Candidate[] = [];
  const evaluated = new Set<string>(); // défis évalués cette fois (pour ne jamais inverser une période ancienne)
  const completions: { challengeId: string; userId: string; periodKey: string }[] = [];
  for (const p of raw.progress) {
    if (floor && p.completedAt < floor) continue;
    cands.push({ rule: 'academy.module', ref: p.slug, at: p.completedAt });
    if (p.pass) cands.push({ rule: 'academy.quiz_pass', ref: p.slug, at: p.completedAt });
    if (p.perfect) cands.push({ rule: 'academy.quiz_perfect', ref: p.slug, at: p.completedAt });
  }
  for (const t of completedTracks(raw, win)) cands.push({ rule: 'academy.track', ref: `track:${t.trackId}`, at: t.at });
  for (const p of raw.proposals) if (!floor || p.at >= floor) cands.push({ rule: 'academy.proposal', ref: p.id, at: p.at });
  for (const e of validEvents(raw, win, min)) {
    cands.push({ rule: 'event.attended', ref: e.id, at: e.startsAt });
    if (e.isDeparture) cands.push({ rule: 'event.departure', ref: e.id, at: e.startsAt });
  }
  for (const c of raw.contributions) if (!floor || c.at >= floor) cands.push({ rule: 'contribution.validated', ref: c.id, at: c.at });

  if (!cfg.disabledFeatures.has('challenges')) {
    const chs = await tx.challenge.findMany({ where: { active: true } });
    for (const ch of chs) {
      const period = ch.period as ChallengePeriod;
      const windows =
        period === 'DAILY' || period === 'WEEKLY' || period === 'MONTHLY'
          ? recentWindows(period, now, floor)
          : [periodWindow(period, now, { startsAt: ch.startsAt, endsAt: ch.endsAt })];
      for (const w of windows) {
        if (period === 'EVENT' && ch.startsAt && ch.startsAt > now) continue;
        const from = w.start && floor ? (w.start > floor ? w.start : floor) : (w.start ?? floor);
        const base = baseOf('challenge.reward', `${ch.id}:${w.key}`);
        evaluated.add(base);
        const value = metricValue(raw, ch.metric as MetricKey, { from, to: w.end }, min);
        if (value >= ch.target) {
          completions.push({ challengeId: ch.id, userId, periodKey: w.key });
          const at = w.end && w.end < now ? new Date(w.end.getTime() - 1) : now;
          if (ch.rewardXp > 0) cands.push({ rule: 'challenge.reward', ref: `${ch.id}:${w.key}`, at, points: ch.rewardXp });
        }
      }
    }
  }
  if (!cfg.disabledFeatures.has('goals')) {
    const goals = await tx.collectiveGoal.findMany({ where: { completedAt: { not: null }, rewardXp: { gt: 0 } } });
    for (const g of goals) {
      const um = GOAL_USER_METRIC[g.metric];
      if (!um) continue;
      const v = metricValue(raw, um, { from: floor && floor > g.startsAt ? floor : g.startsAt, to: g.completedAt }, min);
      if (v >= 1) cands.push({ rule: 'goal.reward', ref: g.id, at: g.completedAt!, points: g.rewardXp });
    }
  }
  cands.sort((a, b) => a.at.getTime() - b.at.getTime() || a.rule.localeCompare(b.rule) || a.ref.localeCompare(b.ref));

  if (completions.length)
    await tx.challengeCompletion.createMany({ data: completions.map((c) => ({ ...c, completedAt: now })), skipDuplicates: true });
  const planned: PlannedEvent[] = [];
  let awarded = 0;
  let reversed = 0;
  let xpDelta = 0;
  const insertAward = async (rule: string, ref: string, points: number, at: Date, n: number) => {
    const ev = await tx.xpEvent.create({
      data: {
        userId,
        ruleKey: rule,
        sourceRef: n > 0 ? `${ref}~${n + 1}` : ref,
        points,
        kind: 'AWARD',
        occurredAt: at,
        seasonId: seasonFor(at),
        batchId: o.batchId ?? null,
      },
    });
    ledger.push(ev);
    state.set(baseOf(rule, ref), { n: n + 1, latest: ev, active: true, adminBlocked: false });
    planned.push({ kind: 'AWARD', ruleKey: rule, sourceRef: ev.sourceRef, points });
    awarded++;
    xpDelta += points;
  };
  const insertReversal = async (rule: string, st: State, reason: string) => {
    const ev = await tx.xpEvent.create({
      data: {
        userId,
        ruleKey: rule,
        sourceRef: `rev:${st.latest.id}`,
        points: -st.latest.points,
        kind: 'REVERSAL',
        reversesId: st.latest.id,
        occurredAt: now,
        seasonId: st.latest.seasonId,
        batchId: o.batchId ?? null,
        reason,
      },
    });
    ledger.push(ev);
    reversalOf.set(st.latest.id, ev);
    st.active = false;
    planned.push({ kind: 'REVERSAL', ruleKey: rule, sourceRef: st.latest.sourceRef, points: -st.latest.points });
    reversed++;
    xpDelta -= st.latest.points;
    const wk = `${rule}|${isoWeekOf(st.latest.occurredAt).key}`;
    weekSum.set(wk, (weekSum.get(wk) ?? 0) - st.latest.points);
    weekCount.set(wk, (weekCount.get(wk) ?? 1) - 1);
  };

  const seen = new Set<string>();
  for (const c of cands) {
    const b = baseOf(c.rule, c.ref);
    seen.add(b);
    const st = state.get(b);
    if (st?.active || st?.adminBlocked) continue;
    const eff = rules.get(c.rule);
    if (!eff?.enabled) continue;
    let pts = c.points ?? eff.points;
    if (pts <= 0) continue;
    const wk = `${c.rule}|${isoWeekOf(c.at).key}`;
    if (eff.def.diminishAfter !== null && (weekCount.get(wk) ?? 0) >= eff.def.diminishAfter) pts = Math.max(1, Math.floor(pts / 2));
    if (eff.weeklyCap !== null) pts = Math.min(pts, eff.weeklyCap - (weekSum.get(wk) ?? 0));
    if (pts <= 0) continue;
    await insertAward(c.rule, c.ref, pts, c.at, st?.n ?? 0);
    weekSum.set(wk, (weekSum.get(wk) ?? 0) + pts);
    weekCount.set(wk, (weekCount.get(wk) ?? 0) + 1);
  }
  // Sources disparues : écriture inverse (jamais d'effacement), pour les règles réversibles seulement.
  const financialChallenges = new Set(
    (await tx.challenge.findMany({ select: { id: true, metric: true } }))
      .filter((c) => METRICS[c.metric as MetricKey].financial)
      .map((c) => c.id),
  );
  for (const [b, st] of [...state]) {
    if (!st.active || seen.has(b)) continue;
    const [rule, ref] = [b.slice(0, b.indexOf('|')), b.slice(b.indexOf('|') + 1)];
    if (rule === 'trophy.award') continue; // géré avec les trophées
    const def = rules.get(rule)?.def;
    if (!def) continue;
    if (rule === 'challenge.reward') {
      if (!evaluated.has(b) || !financialChallenges.has(ref.split(':')[0]!)) continue;
    } else if (!def.reversible) continue;
    await insertReversal(rule, st, 'source_invalidee');
  }

  // ---- trophées ----
  const trophiesAdded: ProgressionReconcileResult['trophiesAdded'] = [];
  const trophiesRevoked: ProgressionReconcileResult['trophiesRevoked'] = [];
  const profile = await tx.progressionProfile.findUnique({ where: { userId } });
  const sumPoints = (): number => ledger.reduce((s, e) => s + e.points, 0);
  if (!cfg.disabledFeatures.has('trophies')) {
    const awardsDb = await tx.trophyAward.findMany({ where: { userId } });
    const awardRow = new Map(awardsDb.map((a) => [`${a.trophyKey}:${a.tier}`, a]));
    const seasonsPlayed = await tx.seasonResult.count({ where: { userId } });
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      const xpTotal = Math.max(0, sumPoints());
      const weeks = new Set(
        ledger
          .filter(
            (e) => e.kind === 'AWARD' && !['trophy.award', 'goal.reward', 'challenge.reward'].includes(e.ruleKey) && !reversalOf.has(e.id),
          )
          .map((e) => isoWeekOf(e.occurredAt).key),
      );
      const facts = lifetimeFacts(raw, {
        from: floor,
        minAttendees: min,
        now,
        xpTotal,
        weeksActive: weeks.size,
        challengesCompleted: await tx.challengeCompletion.count({ where: { userId } }),
        goalsHelped: [...state.entries()].filter(([k, s]) => k.startsWith('goal.reward|') && s.active).length,
        seasonsPlayed,
      });
      for (const def of TROPHIES) {
        const value = facts[def.metric];
        const reached = def.tiers.reduce((n, tr, i) => (value >= tr.at ? i + 1 : n), 0);
        for (let tier = 1; tier <= def.tiers.length; tier++) {
          const key = `${def.key}:${tier}`;
          const row = awardRow.get(key);
          const rarity = def.tiers[tier - 1]!.rarity;
          const tb = baseOf('trophy.award', key);
          if (tier <= reached) {
            if (!row) {
              await tx.trophyAward.create({
                data: { userId, trophyKey: def.key, tier, awardedAt: now, source: 'AUTO', seasonId: seasonFor(now) },
              });
              awardRow.set(key, {
                userId,
                trophyKey: def.key,
                tier,
                awardedAt: now,
                source: 'AUTO',
                seasonId: null,
                revokedAt: null,
                revokeReason: null,
              });
              trophiesAdded.push({ key: def.key, tier, rarity });
              changed = true;
            } else if (row.revokedAt && row.source === 'AUTO') {
              await tx.trophyAward.update({
                where: { userId_trophyKey_tier: { userId, trophyKey: def.key, tier } },
                data: { revokedAt: null, revokeReason: null },
              });
              awardRow.set(key, { ...row, revokedAt: null, revokeReason: null });
              trophiesAdded.push({ key: def.key, tier, rarity });
              changed = true;
            }
            const eff = rules.get('trophy.award');
            const st = state.get(tb);
            if (eff?.enabled && !st?.active && !st?.adminBlocked) {
              await insertAward('trophy.award', key, RARITY_XP[rarity], now, st?.n ?? 0);
              changed = true;
            }
          } else if (row?.source === 'AUTO' && !row.revokedAt) {
            await tx.trophyAward.update({
              where: { userId_trophyKey_tier: { userId, trophyKey: def.key, tier } },
              data: { revokedAt: now, revokeReason: 'conditions_non_remplies' },
            });
            awardRow.set(key, { ...row, revokedAt: now, revokeReason: 'conditions_non_remplies' });
            trophiesRevoked.push({ key: def.key, tier });
            const st = state.get(tb);
            if (st?.active) await insertReversal('trophy.award', st, 'trophee_retire');
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
  }

  const xpTotal = Math.max(0, sumPoints());
  const levelBefore = levelOf(profile?.xpTotal ?? 0);
  const level = levelOf(xpTotal);
  const result: ProgressionReconcileResult = {
    userId,
    awarded,
    reversed,
    xpDelta,
    xpTotal,
    levelBefore,
    level,
    trophiesAdded,
    trophiesRevoked,
    planned,
  };

  // `lastSeenLevel` n'avance JAMAIS ici : seul le membre (célébration vue) le fait, sinon la montée de niveau ne serait jamais montrée.
  await tx.progressionProfile.upsert({
    where: { userId },
    create: { userId, xpTotal, lastSeenLevel: level, lastSyncAt: now },
    update: { xpTotal, lastSyncAt: now },
  });
  if (profile && !o.silent && !o.dryRun && cfg.notifyChannelId && profile.visibility === 'CLAN') {
    const notices: Prisma.ProgressionNoticeCreateManyInput[] = [];
    if (cfg.notifyLevelUps && level > levelBefore && level >= cfg.notifyMinLevel)
      notices.push({ kind: 'LEVEL_UP', userId, ref: `L${level}`, payload: { level } });
    if (cfg.notifyTrophies)
      for (const t of trophiesAdded)
        if (RARITY_RANK[t.rarity] >= RARITY_RANK[cfg.notifyMinRarity])
          notices.push({ kind: 'TROPHY', userId, ref: `T:${t.key}:${t.tier}`, payload: { key: t.key, tier: t.tier } });
    if (notices.length) await tx.progressionNotice.createMany({ data: notices, skipDuplicates: true });
  }
  return result;
}

/** Correspondance entre mesure du clan et mesure individuelle (participation à un objectif collectif). */
export const GOAL_USER_METRIC: Record<string, MetricKey | undefined> = {
  clan_events_attended: 'events_attended',
  clan_departures: 'departures_attended',
  clan_academy_modules: 'academy_modules',
  clan_members_trained: 'academy_modules',
  clan_contributions: 'contributions_validated',
};

const TX_OPTS = { timeout: 30_000, maxWait: 10_000 } as const;

/**
 * Réconcilie un membre. `null` si la progression est désactivée (sauf `force`) ou si le membre n'existe pas.
 * Verrou consultatif par membre : deux réconciliations simultanées se sérialisent, aucun double crédit.
 */
export async function reconcileUser(
  prisma: PrismaClient,
  userId: string,
  o: ReconcileOptions = {},
): Promise<ProgressionReconcileResult | null> {
  const now = o.now ?? new Date();
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled && !o.force) return null;
  const rules = await loadRules(prisma);
  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`xp:${userId}`}))`;
      const r = await reconcileTx(tx, userId, cfg, rules, now, o);
      if (r && o.dryRun) throw new DryRun(r);
      return r;
    }, TX_OPTS);
    if (result) await runUserReconciledHooks(prisma, userId);
    return result;
  } catch (e) {
    if (e instanceof DryRun) return e.result;
    throw e;
  }
}

/** Réconciliation légère au moment où un membre consulte la progression (au plus une par minute et par membre). */
export async function touchUser(prisma: PrismaClient, userId: string, now: Date = new Date()): Promise<ProgressionReconcileResult | null> {
  const p = await prisma.progressionProfile.findUnique({ where: { userId }, select: { lastSyncAt: true } });
  if (p?.lastSyncAt && now.getTime() - p.lastSyncAt.getTime() < 60_000) return null;
  return reconcileUser(prisma, userId, { now });
}
