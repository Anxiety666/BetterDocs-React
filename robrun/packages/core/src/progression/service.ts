import type { Db, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import {
  CLAN_MILESTONES,
  METRICS,
  PERIOD_LABEL,
  RARITY_RANK,
  TITLES,
  TITLE_BY_KEY,
  TROPHIES,
  TROPHY_BY_KEY,
  XP_RULES,
  describeTier,
  fillCount,
  isoWeekOf,
  periodWindow,
  trophyFinancial,
  type ChallengePeriod,
  type MetricKey,
  METRIC_ACTION,
  type Rarity,
  type TitleDef,
  type TrophyDef,
} from './catalog';
import { metricCeiling } from './ceilings';
import { levelBand, levelOf, levelProgress, type LevelProgress } from './curve';
import { loadUserData, lifetimeFacts, metricValue } from './data';
import { loadConfig, loadRules, reconcileUser, touchUser, type ProgressionConfig } from './engine';
import { ProgressionError, ensureSystemChallenges, type ProgressionActor } from './admin';
import { clanMetricValue, evaluateGoals, goalProgress, isFinancialClanMetric, type GoalProgress } from './goals';

/** Qui regarde : seul `canFinance` (droit de consulter les finances) change ce qui est montré. */
export interface Viewer {
  userId: string;
  canFinance: boolean;
  /** Lecture seule : aucune synchronisation n'est lancée (le bot Discord n'a pas le droit d'écrire ; il lit l'état déjà synchronisé par le site). */
  readOnly?: boolean;
}

const SHOWCASE_MAX = 6;
const FINANCIAL_RULES: ReadonlySet<string> = new Set(XP_RULES.filter((r) => r.financial).map((r) => r.key));
export const FINANCIAL_TROPHY_KEYS: string[] = TROPHIES.filter(trophyFinancial).map((t) => t.key);

// ---------------------------------------------------------------------------------------------------------- données du membre
export interface UserState {
  xpTotal: number;
  /** Expérience hors contributions financières (celle qui sert aux classements et aux fiches des autres membres). */
  xpPublic: number;
  facts: Record<MetricKey, number>;
  awards: { trophyKey: string; tier: number; awardedAt: Date; revokedAt: Date | null }[];
}

export async function financialEventFilter(db: Db) {
  const [chs, goals] = await Promise.all([
    db.challenge.findMany({ select: { id: true, metric: true } }),
    db.collectiveGoal.findMany({ select: { id: true, metric: true } }),
  ]);
  const finCh = chs.filter((c) => c.metric in METRICS && METRICS[c.metric as MetricKey].financial).map((c) => c.id);
  const finGoals = goals.filter((g) => isFinancialClanMetric(g.metric)).map((g) => g.id);
  const or = [
    { ruleKey: { in: [...FINANCIAL_RULES] } },
    ...finCh.map((id) => ({ ruleKey: 'challenge.reward', sourceRef: { startsWith: `${id}:` } })),
    ...finGoals.map((id) => ({ ruleKey: 'goal.reward', sourceRef: id })),
    ...FINANCIAL_TROPHY_KEYS.map((k) => ({ ruleKey: 'trophy.award', sourceRef: { startsWith: `${k}:` } })),
  ];
  return { NOT: { OR: or } };
}

/** Expérience hors événements financiers (celle qu'un salon ou un membre sans droit sur les finances peut déduire). */
export async function publicXp(db: Db, userId: string): Promise<number> {
  const f = await financialEventFilter(db);
  const r = await db.xpEvent.aggregate({ where: { userId, ...f }, _sum: { points: true } });
  return Math.max(0, r._sum.points ?? 0);
}

export async function userState(
  db: Db,
  userId: string,
  now: Date,
  cfg?: ProgressionConfig,
  opts: { readOnly?: boolean } = {},
): Promise<UserState | null> {
  const c = cfg ?? (await loadConfig(db));
  // Lecture seule (bot) : le rôle PostgreSQL du bot n'a aucun droit sur l'Académie → ces mesures viennent du registre d'expérience écrit par le site.
  const raw = await loadUserData(db, userId, now, { noAcademy: opts.readOnly });
  if (!raw) return null;
  const [sum, pub, ledger, awards, completions, seasons] = await Promise.all([
    db.xpEvent.aggregate({ where: { userId }, _sum: { points: true } }),
    financialEventFilter(db).then((f) => db.xpEvent.aggregate({ where: { userId, ...f }, _sum: { points: true } })),
    db.xpEvent.findMany({
      where: { userId, kind: 'AWARD', ruleKey: { notIn: ['trophy.award', 'goal.reward', 'challenge.reward'] } },
      select: { occurredAt: true },
    }),
    db.trophyAward.findMany({ where: { userId }, select: { trophyKey: true, tier: true, awardedAt: true, revokedAt: true } }),
    db.challengeCompletion.count({ where: { userId } }),
    db.seasonResult.count({ where: { userId } }),
  ]);
  const xpTotal = Math.max(0, sum._sum.points ?? 0);
  const goalsHelped = await db.xpEvent.count({ where: { userId, ruleKey: 'goal.reward', kind: 'AWARD' } });
  const facts = lifetimeFacts(raw, {
    from: c.countingFrom,
    minAttendees: c.minAttendeesForXp,
    now,
    xpTotal,
    weeksActive: new Set(ledger.map((e) => isoWeekOf(e.occurredAt).key)).size,
    challengesCompleted: completions,
    goalsHelped,
    seasonsPlayed: seasons,
  });
  if (opts.readOnly) {
    // Parcours terminés : relevés dans le registre (les parcours ne sont pas lisibles par le rôle du bot).
    const done = await db.xpEvent.findMany({ where: { userId, kind: 'AWARD', ruleKey: 'academy.track' }, select: { id: true } });
    const undone = done.length
      ? await db.xpEvent.count({ where: { userId, kind: 'REVERSAL', reversesId: { in: done.map((d) => d.id) } } })
      : 0;
    facts.academy_tracks = Math.max(0, done.length - undone);
  }
  return { xpTotal, xpPublic: Math.max(0, pub._sum?.points ?? 0), facts, awards };
}

// ---------------------------------------------------------------------------------------------------------- trophées
export interface TrophyTierDto {
  tier: number;
  at: number;
  rarity: Rarity;
  unlocked: boolean;
  unlockedAt: string | null;
  description: string;
  /** Faux = ce palier dépasse ce que le contenu actuel permet (il nécessite du nouveau contenu). */
  available: boolean;
}
export interface TrophyDto {
  key: string;
  category: string;
  name: string;
  emblem: string;
  secret: boolean;
  locked: boolean;
  description: string;
  tiers: TrophyTierDto[];
  currentTier: number;
  /** Valeur actuelle de la mesure (absente pour un secret non débloqué). */
  value: number | null;
  nextAt: number | null;
  percent: number | null;
  bestRarity: Rarity | null;
  /** Action directe pour progresser (lien interne), si elle existe. */
  action: { href: string; label: string } | null;
}

const tierAvailable = (def: TrophyDef, at: number): boolean => {
  const ceiling = metricCeiling(def.metric);
  return ceiling === null || at <= ceiling;
};

export function trophyDto(def: TrophyDef, st: UserState): TrophyDto {
  const mine = st.awards.filter((a) => a.trophyKey === def.key && !a.revokedAt);
  const currentTier = mine.reduce((m, a) => Math.max(m, a.tier), 0);
  const unlocked = currentTier > 0;
  if (def.secret && !unlocked) {
    return {
      key: def.key,
      category: def.category,
      name: 'Accomplissement secret',
      emblem: 'secret',
      secret: true,
      locked: true,
      description: 'Les conditions sont cachées. À vous de les découvrir.',
      tiers: [],
      currentTier: 0,
      value: null,
      nextAt: null,
      percent: null,
      bestRarity: null,
      action: null,
    };
  }
  const value = st.facts[def.metric];
  const next = def.tiers[currentTier];
  const prev = currentTier > 0 ? def.tiers[currentTier - 1]!.at : 0;
  return {
    key: def.key,
    category: def.category,
    name: def.name,
    emblem: def.emblem,
    secret: !!def.secret,
    locked: !unlocked,
    description: fillCount(def.description, def.tiers[Math.min(currentTier, def.tiers.length - 1)]!.at),
    tiers: def.tiers.map((t, i) => {
      const a = mine.find((m) => m.tier === i + 1);
      return {
        tier: i + 1,
        at: t.at,
        rarity: t.rarity,
        unlocked: !!a,
        unlockedAt: a?.awardedAt.toISOString() ?? null,
        description: describeTier(def, i + 1),
        available: tierAvailable(def, t.at),
      };
    }),
    currentTier,
    value,
    nextAt: next?.at ?? null,
    percent: next ? Math.max(0, Math.min(100, Math.round(((value - prev) / (next.at - prev)) * 100))) : 100,
    bestRarity: currentTier > 0 ? def.tiers[currentTier - 1]!.rarity : null,
    action: METRIC_ACTION[def.metric] ?? null,
  };
}

const visibleTrophyDefs = (v: { canFinance: boolean }): TrophyDef[] => TROPHIES.filter((t) => v.canFinance || !trophyFinancial(t));

// ---------------------------------------------------------------------------------------------------------- titres
export interface TitleDto {
  key: string;
  label: string;
  hint: string;
  unlocked: boolean;
  equipped: boolean;
  secret: boolean;
  /** Rareté d'affichage (cosmétique : plaque du titre), déduite de la condition ; jamais une règle d'attribution. */
  rarity: Rarity;
}
/** Mesures déduites de l'expérience complète (donc indirectement des contributions) : invisibles pour qui n'a pas le droit de voir les finances. */
const XP_DERIVED_METRICS = new Set<string>(['level', 'weeks_active', 'challenges_completed', 'goals_helped']);
export const isXpDerivedMetric = (metric: string): boolean => XP_DERIVED_METRICS.has(metric);
const XP_DERIVED_TROPHY_KEYS: string[] = TROPHIES.filter((t) => XP_DERIVED_METRICS.has(t.metric)).map((t) => t.key);
export function titleXpDerived(def: TitleDef): boolean {
  const cond = def.condition;
  if (cond.kind !== 'trophy') return false;
  return XP_DERIVED_METRICS.has(TROPHY_BY_KEY.get(cond.key)?.metric ?? '');
}
export function titleUnlocked(def: TitleDef, st: UserState, publicView = false): boolean {
  const c = def.condition;
  if (c.kind === 'always') return true;
  if (c.kind === 'level') return levelOf(publicView ? st.xpPublic : st.xpTotal) >= c.level;
  return st.awards.some((a) => a.trophyKey === c.key && a.tier >= c.tier && !a.revokedAt);
}
export function titlesFor(st: UserState, equipped: string | null, v: { canFinance: boolean }): TitleDto[] {
  return TITLES.filter((t) => v.canFinance || !isFinancialTitle(t)).map((t) => {
    const unlocked = titleUnlocked(t, st);
    return {
      key: t.key,
      label: t.secret && !unlocked ? 'Titre secret' : t.label,
      hint: t.secret && !unlocked ? 'Conditions cachées.' : t.hint,
      unlocked,
      equipped: unlocked && equipped === t.key,
      secret: !!t.secret,
      // un titre secret verrouillé ne révèle pas sa rareté
      rarity: t.secret && !unlocked ? 'COMMON' : titleRarity(t),
    };
  });
}
/** Rareté d'affichage d'un titre : toujours = commun ; niveau = selon le palier ; trophée = rareté du palier exigé. */
export function titleRarity(def: TitleDef): Rarity {
  const cond = def.condition;
  if (cond.kind === 'always') return 'COMMON';
  if (cond.kind === 'level')
    return cond.level >= 75
      ? 'LEGENDARY'
      : cond.level >= 50
        ? 'EPIC'
        : cond.level >= 25
          ? 'RARE'
          : cond.level >= 10
            ? 'UNCOMMON'
            : 'COMMON';
  return TROPHY_BY_KEY.get(cond.key)?.tiers[cond.tier - 1]?.rarity ?? 'COMMON';
}
export const isFinancialTitle = (t: TitleDef): boolean =>
  t.condition.kind === 'trophy' &&
  ((): boolean => {
    const d = TROPHY_BY_KEY.get((t.condition as { key: string }).key);
    return !!d && trophyFinancial(d);
  })();

// ---------------------------------------------------------------------------------------------------------- défis
export interface ChallengeDto {
  id: string;
  title: string;
  description: string;
  period: ChallengePeriod;
  periodLabel: string;
  target: number;
  value: number;
  rewardXp: number;
  done: boolean;
  deadline: string | null;
  /** Défi événementiel non commencé / terminé. */
  state: 'ACTIVE' | 'DONE' | 'UPCOMING' | 'EXPIRED';
}
export async function challengesFor(
  db: Db,
  userId: string,
  cfg: ProgressionConfig,
  v: { canFinance: boolean; readOnly?: boolean },
  now: Date,
): Promise<ChallengeDto[]> {
  if (cfg.disabledFeatures.has('challenges')) return [];
  const raw = await loadUserData(db, userId, now, { noAcademy: v.readOnly });
  if (!raw) return [];
  const chs = await db.challenge.findMany({ where: { active: true }, orderBy: [{ period: 'asc' }, { createdAt: 'asc' }] });
  const floor = cfg.countingFrom;
  const out: ChallengeDto[] = [];
  for (const ch of chs) {
    const metric = ch.metric as MetricKey;
    if (!(metric in METRICS) || (!v.canFinance && METRICS[metric].financial)) continue;
    const period = ch.period as ChallengePeriod;
    const w = periodWindow(period, now, { startsAt: ch.startsAt, endsAt: ch.endsAt });
    if (
      period === 'EVENT' &&
      ch.endsAt &&
      ch.endsAt < now &&
      !(await db.challengeCompletion.findFirst({ where: { challengeId: ch.id, userId } }))
    ) {
      continue;
    }
    const from = w.start && floor ? (w.start > floor ? w.start : floor) : (w.start ?? floor);
    const value = metricValue(raw, metric, { from, to: w.end }, cfg.minAttendeesForXp);
    const done = value >= ch.target;
    const upcoming = period === 'EVENT' && !!ch.startsAt && ch.startsAt > now;
    out.push({
      id: ch.id,
      title: ch.title,
      description: ch.description,
      period,
      periodLabel: PERIOD_LABEL[period],
      target: ch.target,
      value: Math.min(value, ch.target),
      rewardXp: ch.rewardXp,
      done,
      deadline: w.end?.toISOString() ?? null,
      state: upcoming ? 'UPCOMING' : done ? 'DONE' : 'ACTIVE',
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------- suggestions « proches du déblocage »
export interface NearItem {
  kind: 'trophy' | 'level' | 'title';
  key: string;
  label: string;
  hint: string;
  value: number;
  target: number;
  percent: number;
  rarity: Rarity | null;
  /** Lien direct vers l'action qui fait progresser (page du site), si elle existe. */
  href: string | null;
  actionLabel: string | null;
}
/**
 * « Bientôt à portée » : seulement ce qui est réellement proche. Un palier à 0 % n'est JAMAIS « presque débloqué » (il va dans `discoverIdeas`),
 * un palier qui dépasse le contenu actuel n'est jamais proposé, un titre de niveau n'apparaît que s'il est à quelques niveaux.
 */
export function nearUnlocks(st: UserState, v: { canFinance: boolean }, limit = 5): NearItem[] {
  const items: NearItem[] = [];
  for (const def of visibleTrophyDefs(v)) {
    if (def.secret) continue; // un secret ne se « suggère » jamais
    const t = trophyDto(def, st);
    if (t.nextAt === null || t.value === null || t.percent === null) continue;
    if (!tierAvailable(def, t.nextAt)) continue;
    const remaining = t.nextAt - t.value;
    if (t.percent < 25 && remaining > 2) continue;
    if (t.value <= 0) continue;
    const tier = def.tiers[t.currentTier]!;
    items.push({
      kind: 'trophy',
      key: `${def.key}:${t.currentTier + 1}`,
      label: def.name,
      hint: describeTier(def, t.currentTier + 1),
      value: Math.min(t.value, t.nextAt),
      target: t.nextAt,
      percent: t.percent,
      rarity: tier.rarity,
      href: t.action?.href ?? null,
      actionLabel: t.action?.label ?? null,
    });
  }
  const lp = levelProgress(v.canFinance ? st.xpTotal : st.xpPublic);
  const lvl = lp.level;
  if (lvl < 100)
    items.push({
      kind: 'level',
      key: `level:${lvl + 1}`,
      label: `Niveau ${lvl + 1}`,
      hint: `Encore ${lp.needed - lp.into} points d’expérience.`,
      value: lp.into,
      target: lp.needed,
      percent: Math.round(lp.ratio * 100),
      rarity: null,
      href: '/progression?onglet=defis',
      actionLabel: 'Voir les défis',
    });
  // Titres atteignables par un niveau : seulement quand le niveau est proche (≤ 10 niveaux ou ≥ 60 % du chemin).
  for (const t of TITLES) {
    if (t.condition.kind !== 'level' || titleUnlocked(t, st, !v.canFinance)) continue;
    const need = t.condition.level;
    if (need - lvl > 10 && lvl / need < 0.6) continue;
    items.push({
      kind: 'title',
      key: t.key,
      label: `Titre « ${t.label} »`,
      hint: t.hint,
      value: lvl,
      target: need,
      percent: Math.round((lvl / need) * 100),
      rarity: null,
      href: null,
      actionLabel: null,
    });
  }
  return items
    .filter((i) => i.percent < 100)
    .sort((a, b) => b.percent - a.percent || a.key.localeCompare(b.key))
    .slice(0, limit);
}

export interface DiscoverItem {
  key: string;
  label: string;
  hint: string;
  rarity: Rarity;
  href: string | null;
  actionLabel: string | null;
}
/** Premiers pas : accomplissements encore à 0 % et réalisables AUJOURD'HUI (contenu existant), les plus accessibles d'abord, avec le lien de l'action. */
export function discoverIdeas(st: UserState, v: { canFinance: boolean }, limit = 3): DiscoverItem[] {
  const out: (DiscoverItem & { at: number })[] = [];
  for (const def of visibleTrophyDefs(v)) {
    if (def.secret) continue;
    const t = trophyDto(def, st);
    if (t.currentTier > 0 || (t.value ?? 0) > 0 || !tierAvailable(def, def.tiers[0]!.at)) continue;
    const action = METRIC_ACTION[def.metric];
    if (!action) continue; // pas d'action directe = pas d'idée à proposer (ancienneté, régularité…)
    out.push({
      key: def.key,
      label: def.name,
      hint: describeTier(def, 1),
      rarity: def.tiers[0]!.rarity,
      href: action.href,
      actionLabel: action.label,
      at: def.tiers[0]!.at,
    });
  }
  return out
    .sort((a, b) => a.at - b.at || RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity] || a.key.localeCompare(b.key))
    .slice(0, limit)
    .map(({ at: _at, ...rest }) => rest);
}

// ---------------------------------------------------------------------------------------------------------- vue d'ensemble (« mon espace »)
export interface Overview {
  enabled: boolean;
  level: LevelProgress;
  band: { index: number; name: string };
  xpTotal: number;
  xpThisWeek: number;
  visibility: 'PRIVATE' | 'CLAN';
  equippedTitle: { key: string; label: string } | null;
  showcase: TrophyDto[];
  recent: { key: string; name: string; tier: number; rarity: Rarity; at: string }[];
  trophyCount: { unlocked: number; total: number };
  near: NearItem[];
  discover: DiscoverItem[];
  challenges: ChallengeDto[];
  goals: GoalProgress[];
  stats: { label: string; value: string }[];
  /** Montée de niveau à célébrer (une seule fois : `markLevelSeen`). */
  celebrate: { fromLevel: number; toLevel: number } | null;
  rankingsEnabled: boolean;
  seasonsEnabled: boolean;
}

export async function getOverview(prisma: PrismaClient, viewer: Viewer, now: Date = new Date()): Promise<Overview> {
  const cfg = await loadConfig(prisma);
  const empty = (): Overview => ({
    enabled: false,
    level: levelProgress(0),
    band: levelBand(1),
    xpTotal: 0,
    xpThisWeek: 0,
    visibility: 'PRIVATE',
    equippedTitle: null,
    showcase: [],
    recent: [],
    trophyCount: { unlocked: 0, total: 0 },
    near: [],
    discover: [],
    challenges: [],
    goals: [],
    stats: [],
    celebrate: null,
    rankingsEnabled: false,
    seasonsEnabled: false,
  });
  if (!cfg.enabled) return empty();
  if (!viewer.readOnly) {
    await ensureSystemChallenges(prisma);
    await touchUser(prisma, viewer.userId, now);
  }
  const st = await userState(prisma, viewer.userId, now, cfg, { readOnly: viewer.readOnly });
  if (!st) return empty();
  const prof = await prisma.progressionProfile.findUnique({ where: { userId: viewer.userId } });
  const lp = levelProgress(st.xpTotal);
  const week = isoWeekOf(now);
  const wk = await prisma.xpEvent.aggregate({ where: { userId: viewer.userId, occurredAt: { gte: week.start } }, _sum: { points: true } });
  const defs = visibleTrophyDefs(viewer);
  const active = st.awards.filter((a) => !a.revokedAt);
  const showcaseKeys = (prof?.showcase ?? []).filter((k) => active.some((a) => a.trophyKey === k));
  const title = prof?.equippedTitle ? TITLE_BY_KEY.get(prof.equippedTitle) : undefined;
  const titleOk = title && titleUnlocked(title, st) && (viewer.canFinance || !isFinancialTitle(title));
  const goals = cfg.disabledFeatures.has('goals')
    ? []
    : await Promise.all(
        (
          await prisma.collectiveGoal.findMany({
            where: { OR: [{ active: true }, { completedAt: { gte: new Date(now.getTime() - 14 * 86_400_000) } }] },
            orderBy: { startsAt: 'desc' },
            take: 8,
          })
        ).map((g) => goalProgress(prisma, g, cfg.minAttendeesForXp, now, viewer.readOnly)),
      ).then((l) => l.filter((g) => viewer.canFinance || !g.financial));
  const recent = active
    .filter((a) => viewer.canFinance || !FINANCIAL_TROPHY_KEYS.includes(a.trophyKey))
    .sort((a, b) => b.awardedAt.getTime() - a.awardedAt.getTime())
    .slice(0, 5)
    .flatMap((a) => {
      const d = TROPHY_BY_KEY.get(a.trophyKey);
      return d ? [{ key: d.key, name: d.name, tier: a.tier, rarity: d.tiers[a.tier - 1]!.rarity, at: a.awardedAt.toISOString() }] : [];
    });
  const f = st.facts;
  const stats = [
    { label: 'Jours dans le clan', value: String(f.tenure_days) },
    { label: 'Semaines actives', value: String(f.weeks_active) },
    { label: 'Opérations effectuées', value: String(f.events_attended) },
    { label: 'Meilleure semaine (opérations)', value: String(f.ops_best_week) },
    { label: 'Modules d’Académie terminés', value: String(f.academy_modules) },
    { label: 'Quiz réussis', value: String(f.academy_quiz_pass) },
    { label: 'Défis accomplis', value: String(f.challenges_completed) },
    ...(viewer.canFinance ? [{ label: 'Jours de contribution validée', value: String(f.contributions_validated) }] : []),
  ];
  const level = lp.level;
  const lastSeen = prof?.lastSeenLevel ?? 1;
  return {
    enabled: true,
    level: lp,
    band: levelBand(level),
    xpTotal: st.xpTotal,
    xpThisWeek: Math.max(0, wk._sum.points ?? 0),
    visibility: (prof?.visibility as 'PRIVATE' | 'CLAN' | undefined) ?? 'PRIVATE',
    equippedTitle: titleOk ? { key: title.key, label: title.label } : null,
    showcase: showcaseKeys.flatMap((k) => {
      const d = TROPHY_BY_KEY.get(k);
      return d && (viewer.canFinance || !trophyFinancial(d)) ? [trophyDto(d, st)] : [];
    }),
    recent,
    trophyCount: {
      unlocked: defs.filter((d) => active.some((a) => a.trophyKey === d.key)).length,
      total: defs.length,
    },
    near: nearUnlocks(st, viewer),
    discover: discoverIdeas(st, viewer),
    challenges: await challengesFor(prisma, viewer.userId, cfg, viewer, now),
    goals,
    stats,
    celebrate: level > lastSeen ? { fromLevel: lastSeen, toLevel: level } : null,
    rankingsEnabled: cfg.rankingsEnabled,
    seasonsEnabled: cfg.seasonsEnabled,
  };
}

export async function markLevelSeen(prisma: PrismaClient, userId: string): Promise<void> {
  const sum = await prisma.xpEvent.aggregate({ where: { userId }, _sum: { points: true } });
  const lvl = levelOf(Math.max(0, sum._sum.points ?? 0));
  await prisma.progressionProfile.upsert({ where: { userId }, create: { userId, lastSeenLevel: lvl }, update: { lastSeenLevel: lvl } });
}

export async function getTrophies(
  prisma: PrismaClient,
  viewer: Viewer,
  now: Date = new Date(),
): Promise<{ categories: { name: string; items: TrophyDto[] }[]; unlocked: number; total: number }> {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled || cfg.disabledFeatures.has('trophies')) return { categories: [], unlocked: 0, total: 0 };
  if (!viewer.readOnly) await touchUser(prisma, viewer.userId, now);
  const st = await userState(prisma, viewer.userId, now, cfg, { readOnly: viewer.readOnly });
  if (!st) return { categories: [], unlocked: 0, total: 0 };
  const defs = visibleTrophyDefs(viewer);
  const cats = new Map<string, TrophyDto[]>();
  for (const d of defs) {
    const arr = cats.get(d.category) ?? [];
    arr.push(trophyDto(d, st));
    cats.set(d.category, arr);
  }
  const all = [...cats.values()].flat();
  return {
    categories: [...cats.entries()].map(([name, items]) => ({ name, items })),
    unlocked: all.filter((t) => !t.locked).length,
    total: all.length,
  };
}

export async function getTitles(prisma: PrismaClient, viewer: Viewer, now: Date = new Date()): Promise<TitleDto[]> {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled || cfg.disabledFeatures.has('titles')) return [];
  const st = await userState(prisma, viewer.userId, now, cfg, { readOnly: viewer.readOnly });
  if (!st) return [];
  const prof = await prisma.progressionProfile.findUnique({ where: { userId: viewer.userId }, select: { equippedTitle: true } });
  return titlesFor(st, prof?.equippedTitle ?? null, viewer);
}

export interface HistoryItem {
  at: string;
  label: string;
  points: number;
}
export async function getHistory(prisma: PrismaClient, viewer: Viewer, take = 50): Promise<HistoryItem[]> {
  const rows = await prisma.xpEvent.findMany({
    where: { userId: viewer.userId },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: Math.min(take, 100),
  });
  const label = (r: (typeof rows)[number]): string => {
    if (r.kind === 'MANUAL') return 'Ajustement par le staff';
    const def = XP_RULES.find((x) => x.key === r.ruleKey);
    if (!def) return 'Activité validée';
    if (!viewer.canFinance && def.financial) return 'Activité de la communauté';
    return (r.kind === 'REVERSAL' ? 'Correction : ' : '') + def.label;
  };
  return rows.map((r) => ({ at: r.occurredAt.toISOString(), label: label(r), points: r.points }));
}

// ---------------------------------------------------------------------------------------------------------- réglages du membre
export async function setVisibility(prisma: PrismaClient, userId: string, visibility: 'PRIVATE' | 'CLAN'): Promise<void> {
  await prisma.progressionProfile.upsert({ where: { userId }, create: { userId, visibility }, update: { visibility } });
  if (visibility === 'PRIVATE')
    await prisma.progressionNotice.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'SKIPPED' } });
}

export async function equipTitle(prisma: PrismaClient, viewer: Viewer, key: string | null, now: Date = new Date()): Promise<void> {
  if (key !== null) {
    const def = TITLE_BY_KEY.get(key);
    const st = await userState(prisma, viewer.userId, now);
    if (!def || !st || !titleUnlocked(def, st) || (!viewer.canFinance && isFinancialTitle(def)))
      throw new ProgressionError('title', 'Ce titre n’est pas débloqué.', 403);
  }
  await prisma.progressionProfile.upsert({
    where: { userId: viewer.userId },
    create: { userId: viewer.userId, equippedTitle: key },
    update: { equippedTitle: key },
  });
}

export async function setShowcase(prisma: PrismaClient, viewer: Viewer, keys: string[]): Promise<void> {
  const uniq = [...new Set(keys)];
  if (uniq.length > SHOWCASE_MAX) throw new ProgressionError('showcase', `La vitrine contient ${SHOWCASE_MAX} trophées au plus.`);
  const owned = await prisma.trophyAward.findMany({
    where: { userId: viewer.userId, revokedAt: null, trophyKey: { in: uniq } },
    select: { trophyKey: true },
  });
  const have = new Set(owned.map((o) => o.trophyKey));
  for (const k of uniq) {
    const d = TROPHY_BY_KEY.get(k);
    if (!d || !have.has(k) || (!viewer.canFinance && trophyFinancial(d)))
      throw new ProgressionError('showcase', 'Trophée non débloqué.', 403);
  }
  await prisma.progressionProfile.upsert({
    where: { userId: viewer.userId },
    create: { userId: viewer.userId, showcase: uniq },
    update: { showcase: uniq },
  });
}

// ---------------------------------------------------------------------------------------------------------- fiche publique d'un autre membre
export interface PlayerCard {
  userId: string;
  level: number;
  band: string;
  xp: number;
  ratio: number;
  title: string | null;
  showcase: TrophyDto[];
  recent: { key: string; name: string; rarity: Rarity }[];
  /** Domaines où le membre a une activité réelle et vérifiable (au moins 3 actes), du plus fort au plus faible. */
  specialties: { label: string; detail: string; count: number }[];
  stats: { label: string; value: string }[];
  /** Vrai si le viewer peut voir la progression complète (financière incluse). */
  full: boolean;
}
/** Spécialités déduites UNIQUEMENT de l'activité enregistrée (jamais déclarée, jamais financière) : seuil de 3 actes minimum. */
export function specialtiesOf(facts: Record<string, number>): { label: string; detail: string; count: number }[] {
  const defs: { label: string; n: number; unit: (n: number) => string }[] = [
    { label: 'Opérations', n: facts.events_attended ?? 0, unit: (n) => `${n} opération${n > 1 ? 's' : ''} effectuée${n > 1 ? 's' : ''}` },
    { label: 'Académie', n: facts.academy_modules ?? 0, unit: (n) => `${n} module${n > 1 ? 's' : ''} terminé${n > 1 ? 's' : ''}` },
    { label: 'Quiz sans faute', n: facts.academy_quiz_perfect ?? 0, unit: (n) => `${n} quiz réussi${n > 1 ? 's' : ''} sans faute` },
    {
      label: 'Départs collectifs',
      n: facts.departures_attended ?? 0,
      unit: (n) => `${n} départ${n > 1 ? 's' : ''} suivi${n > 1 ? 's' : ''}`,
    },
  ];
  return defs
    .filter((d) => d.n >= 3)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map((d) => ({ label: d.label, detail: d.unit(d.n), count: d.n }));
}

/** Fiche visible par un autre membre : uniquement si le membre a choisi « Clan ». Sans le droit financier : niveau et trophées calculés SANS contributions. */
export async function getPlayerCard(
  prisma: PrismaClient,
  viewer: Viewer,
  targetUserId: string,
  now: Date = new Date(),
  opts: { publicOnly?: boolean } = {},
): Promise<PlayerCard | null> {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled) return null;
  const self = viewer.userId === targetUserId;
  const prof = await prisma.progressionProfile.findUnique({ where: { userId: targetUserId } });
  if (!prof || (!self && prof.visibility !== 'CLAN')) return null;
  // Un membre parti du serveur n'a plus de fiche visible des autres (la sienne reste lisible pour lui-même).
  if (!self && !(await prisma.user.findUnique({ where: { id: targetUserId }, select: { inGuild: true } }))?.inGuild) return null;
  const st = await userState(prisma, targetUserId, now, cfg, { readOnly: viewer.readOnly });
  if (!st) return null;
  // `publicOnly` : vue des AUTRES même pour le membre lui-même (carte exportée, partageable hors du site).
  const full = !opts.publicOnly && (self || viewer.canFinance);
  const xp = full ? st.xpTotal : st.xpPublic;
  const lp = levelProgress(xp);
  const active = st.awards.filter(
    (a) =>
      !a.revokedAt &&
      (full || (!FINANCIAL_TROPHY_KEYS.includes(a.trophyKey) && !XP_DERIVED_METRICS.has(TROPHY_BY_KEY.get(a.trophyKey)?.metric ?? ''))),
  );
  const title = prof.equippedTitle ? TITLE_BY_KEY.get(prof.equippedTitle) : undefined;
  const titleOk = title && titleUnlocked(title, st, !full) && (full || (!isFinancialTitle(title) && !titleXpDerived(title)));
  return {
    userId: targetUserId,
    level: lp.level,
    band: levelBand(lp.level).name,
    xp,
    ratio: lp.ratio,
    title: titleOk ? title.label : null,
    showcase: prof.showcase.flatMap((k) => {
      const d = TROPHY_BY_KEY.get(k);
      return d && active.some((a) => a.trophyKey === k) ? [trophyDto(d, st)] : [];
    }),
    recent: active
      .sort((a, b) => b.awardedAt.getTime() - a.awardedAt.getTime() || b.tier - a.tier)
      .filter((a, i, all) => all.findIndex((o) => o.trophyKey === a.trophyKey) === i) // un trophée une seule fois (son palier le plus haut/récent)
      .slice(0, 3)
      .flatMap((a) => {
        const d = TROPHY_BY_KEY.get(a.trophyKey);
        return d ? [{ key: d.key, name: d.name, rarity: d.tiers[a.tier - 1]!.rarity }] : [];
      }),
    specialties: specialtiesOf(st.facts),
    stats: [
      { label: 'Jours dans le clan', value: String(st.facts.tenure_days) },
      { label: 'Opérations effectuées', value: String(st.facts.events_attended) },
      { label: 'Modules d’Académie terminés', value: String(st.facts.academy_modules) },
      { label: 'Trophées débloqués', value: String(new Set(active.map((a) => a.trophyKey)).size) },
    ],
    full,
  };
}

// ---------------------------------------------------------------------------------------------------------- classements
export const BOARDS = ['xp', 'week', 'season', 'operations', 'academy', 'trophies'] as const;
export type Board = (typeof BOARDS)[number];
export const BOARD_LABEL: Record<Board, string> = {
  xp: 'Expérience globale',
  week: 'Cette semaine',
  season: 'Saison en cours',
  operations: 'Participation aux opérations',
  academy: 'Académie',
  trophies: 'Trophées',
};
export interface BoardRow {
  rank: number;
  userId: string;
  name: string;
  avatar: string | null;
  level: number;
  value: number;
  title: string | null;
  me: boolean;
}
export interface BoardResult {
  board: Board;
  enabled: boolean;
  unit: string;
  rows: BoardRow[];
  me: { rank: number; value: number } | null;
  /** Le membre n'est pas dans le classement (il ne l'a pas choisi). */
  optedIn: boolean;
  note: string;
}

/**
 * Classements : réservés aux membres qui ont choisi la visibilité « Clan », SANS aucune donnée financière :
 * l'expérience comptée exclut les contributions (et trophées/défis/objectifs financiers), si bien que la richesse ne donne aucun avantage
 * et que le classement ne révèle rien d'indirect sur les finances.
 */
export async function getLeaderboard(
  prisma: PrismaClient,
  viewer: Viewer,
  board: Board,
  now: Date = new Date(),
  limit = 20,
): Promise<BoardResult> {
  const cfg = await loadConfig(prisma);
  const note = 'Hors contributions financières : seuls les membres ayant choisi la visibilité « Clan » apparaissent.';
  const base: BoardResult = {
    board,
    enabled: cfg.enabled && cfg.rankingsEnabled,
    unit: board === 'trophies' ? 'trophées' : 'points',
    rows: [],
    me: null,
    optedIn: false,
    note,
  };
  if (!base.enabled) return base;
  if (board === 'season' && !cfg.seasonsEnabled) return { ...base, enabled: false };
  const visibleAll = await prisma.progressionProfile.findMany({
    where: { visibility: 'CLAN' },
    select: { userId: true, equippedTitle: true },
  });
  // Un membre parti du serveur disparaît des classements (comme sa fiche).
  const present = new Set(
    (await prisma.user.findMany({ where: { id: { in: visibleAll.map((p) => p.userId) }, inGuild: true }, select: { id: true } })).map(
      (u) => u.id,
    ),
  );
  const visible = visibleAll.filter((p) => present.has(p.userId));
  const ids = visible.map((p) => p.userId);
  base.optedIn = ids.includes(viewer.userId);
  if (!ids.length) return base;
  const fin = await financialEventFilter(prisma);
  let totals: { userId: string; value: number }[];
  if (board === 'trophies') {
    const rows = await prisma.trophyAward.groupBy({
      by: ['userId'],
      where: { userId: { in: ids }, revokedAt: null, NOT: { trophyKey: { in: [...FINANCIAL_TROPHY_KEYS, ...XP_DERIVED_TROPHY_KEYS] } } },
      _count: { userId: true },
    });
    totals = rows.map((r) => ({ userId: r.userId, value: r._count.userId }));
  } else {
    let where: Record<string, unknown> = { userId: { in: ids }, ...fin };
    if (board === 'week') where = { ...where, occurredAt: { gte: isoWeekOf(now).start } };
    if (board === 'operations') where = { ...where, ruleKey: { in: ['event.attended', 'event.departure'] } };
    if (board === 'academy') where = { ...where, ruleKey: { startsWith: 'academy.' } };
    if (board === 'season') {
      const s = await prisma.season.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
      if (!s) return base;
      where = { ...where, seasonId: s.id };
    }
    const rows = await prisma.xpEvent.groupBy({ by: ['userId'], where, _sum: { points: true } });
    totals = rows.map((r) => ({ userId: r.userId, value: Math.max(0, r._sum.points ?? 0) }));
  }
  totals = totals.filter((t) => t.value > 0).sort((a, b) => b.value - a.value || a.userId.localeCompare(b.userId));
  // Rang « à égalité » (compétition standard : 1, 2, 2, 4).
  const ranked = totals.map((t, i) => ({ ...t, rank: i > 0 && totals[i - 1]!.value === t.value ? 0 : i + 1 }));
  for (let i = 0; i < ranked.length; i++) if (ranked[i]!.rank === 0) ranked[i]!.rank = ranked[i - 1]!.rank;
  const me = ranked.find((r) => r.userId === viewer.userId);
  const top = ranked.slice(0, limit);
  const need = new Set(top.map((t) => t.userId));
  const users = await prisma.user.findMany({
    where: { id: { in: [...need] } },
    select: { id: true, username: true, globalName: true, avatar: true, discordId: true },
  });
  // Cohérence des niveaux entre interfaces (13.3.1) : qui détient le droit financier voit l'expérience COMPLÈTE de chacun, et chacun voit
  // sa PROPRE ligne avec son niveau complet (celui de sa page PROGRESSION) ; les autres lignes restent calculées sur l'expérience publique.
  const showFull = viewer.canFinance;
  const lvlRows = await prisma.xpEvent.groupBy({
    by: ['userId'],
    where: { userId: { in: [...need] }, ...(showFull ? {} : fin) },
    _sum: { points: true },
  });
  const lvl = new Map(lvlRows.map((p) => [p.userId, levelOf(Math.max(0, p._sum.points ?? 0))]));
  if (!showFull && need.has(viewer.userId)) {
    const own = await prisma.xpEvent.aggregate({ where: { userId: viewer.userId }, _sum: { points: true } });
    lvl.set(viewer.userId, levelOf(Math.max(0, own._sum.points ?? 0)));
  }
  const titleOf = new Map(visible.map((p) => [p.userId, p.equippedTitle]));
  const uMap = new Map(users.map((u) => [u.id, u]));
  return {
    ...base,
    rows: top.map((t) => {
      const u = uMap.get(t.userId);
      const tk = titleOf.get(t.userId);
      const def = tk ? TITLE_BY_KEY.get(tk) : undefined;
      return {
        rank: t.rank,
        userId: t.userId,
        name: u?.globalName ?? u?.username ?? 'Membre',
        avatar: u?.avatar ?? null,
        level: lvl.get(t.userId) ?? 1,
        value: t.value,
        // Les titres financiers ne s'affichent jamais dans un classement.
        title: def && !isFinancialTitle(def) ? def.label : null,
        me: t.userId === viewer.userId,
      };
    }),
    me: me ? { rank: me.rank, value: me.value } : null,
    note: showFull
      ? 'Niveaux calculés sur l’expérience complète. Les contributions financières ne comptent jamais dans les classements de points.'
      : `${note} Le niveau des autres membres est calculé sur leur expérience publique ; le vôtre est celui de votre page PROGRESSION.`,
  };
}

// ---------------------------------------------------------------------------------------------------------- objectifs et jalons du clan
export async function getClanOverview(prisma: PrismaClient, viewer: { canFinance: boolean; readOnly?: boolean }, now: Date = new Date()) {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled)
    return {
      goals: [] as GoalProgress[],
      milestones: [] as { key: string; name: string; rarity: Rarity; at: number; value: number; reached: boolean }[],
      records: [] as { label: string; value: string }[],
    };
  if (!viewer.readOnly) await evaluateGoals(prisma, now);
  const goals = cfg.disabledFeatures.has('goals')
    ? []
    : (
        await Promise.all(
          (await prisma.collectiveGoal.findMany({ orderBy: { startsAt: 'desc' }, take: 20 })).map((g) =>
            goalProgress(prisma, g, cfg.minAttendeesForXp, now, viewer.readOnly),
          ),
        )
      ).filter((g) => viewer.canFinance || !g.financial);
  // Membres récompensés par un objectif atteint (identifiants seulement ; l'appelant ne garde que ceux dont l'identité est visible).
  for (const g of goals) {
    if (g.state !== 'COMPLETED') continue;
    const ev = await prisma.xpEvent.findMany({
      where: { ruleKey: 'goal.reward', sourceRef: g.id, kind: 'AWARD' },
      select: { userId: true },
      orderBy: { occurredAt: 'asc' },
      take: 60,
    });
    g.helpers = [...new Set(ev.map((e) => e.userId))];
  }
  const from = cfg.countingFrom ?? new Date(0);
  const metrics = new Map<string, number>();
  const milestones = [];
  for (const m of CLAN_MILESTONES) {
    if (!viewer.canFinance && isFinancialClanMetric(m.metric)) continue;
    if (!metrics.has(m.metric))
      metrics.set(m.metric, await clanMetricValue(prisma, m.metric, from, null, cfg.minAttendeesForXp, viewer.readOnly));
    const value = metrics.get(m.metric)!;
    milestones.push({ key: m.key, name: m.name, rarity: m.rarity, at: m.at, value: Math.min(value, m.at), reached: value >= m.at });
  }
  milestones.sort((a, b) => RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity]);
  // Records : jamais de données individuelles privées ni financières.
  const done = await prisma.collectiveGoal.count({ where: { completedAt: { not: null } } });
  const records = [{ label: 'Objectifs collectifs atteints', value: String(done) }];
  return { goals, milestones, records };
}

// ---------------------------------------------------------------------------------------------------------- synchronisation globale (sans service permanent)
const GLOBAL_SYNC_MIN_INTERVAL_MS = 5 * 60_000;
/** Recalcule un lot de membres (les plus anciennement synchronisés). Verrou consultatif non bloquant : un seul traitement à la fois. */
export async function syncGlobal(
  prisma: PrismaClient,
  now: Date = new Date(),
  opts: { limit?: number; force?: boolean; budgetMs?: number } = {},
): Promise<{ ran: boolean; users: number; goals: number }> {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled) return { ran: false, users: 0, goals: 0 };
  if (!opts.force && cfg.lastGlobalSyncAt && now.getTime() - cfg.lastGlobalSyncAt.getTime() < GLOBAL_SYNC_MIN_INTERVAL_MS)
    return { ran: false, users: 0, goals: 0 };
  // Verrou de transaction : libéré automatiquement avec la connexion qui le porte (jamais « perdu » dans le pool de connexions).
  return prisma.$transaction(
    async (lockTx) => {
      const got = await lockTx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext('xp:global')) AS ok`;
      if (!got[0]?.ok) return { ran: false, users: 0, goals: 0 };
      await ensureSystemChallenges(prisma);
      const users = await prisma.user.findMany({ where: { inGuild: true }, select: { id: true }, orderBy: { id: 'asc' } });
      const profs = new Map(
        (await prisma.progressionProfile.findMany({ select: { userId: true, lastSyncAt: true } })).map((p) => [p.userId, p.lastSyncAt]),
      );
      const order = users.sort((a, b) => (profs.get(a.id)?.getTime() ?? 0) - (profs.get(b.id)?.getTime() ?? 0)).slice(0, opts.limit ?? 150);
      let n = 0;
      // Temps borné : un traitement long ne retient jamais le verrou ni une lecture ; le reste est repris au prochain passage.
      const started = Date.now();
      const budget = opts.budgetMs ?? 20_000;
      for (const u of order) {
        if (Date.now() - started > budget) break;
        if (await reconcileUser(prisma, u.id, { now })) n++;
      }
      const goals = (await evaluateGoals(prisma, now)).length;
      await prisma.progressionSettings.update({ where: { id: 1 }, data: { lastGlobalSyncAt: now } });
      return { ran: true, users: n, goals };
    },
    { timeout: 300_000, maxWait: 10_000 },
  );
}

// ---------------------------------------------------------------------------------------------------------- administration : aperçu, revue, abus
export async function adminOverview(prisma: PrismaClient, now: Date = new Date(), viewer: { canFinance: boolean } = { canFinance: false }) {
  const [cfg, rules, challenges, goals, seasons, members, events, trophies] = await Promise.all([
    loadConfig(prisma),
    loadRules(prisma),
    prisma.challenge.findMany({ orderBy: [{ period: 'asc' }, { createdAt: 'asc' }] }),
    prisma.collectiveGoal.findMany({ orderBy: { startsAt: 'desc' }, take: 30 }),
    prisma.season.findMany({ orderBy: { number: 'desc' }, take: 20, include: { _count: { select: { results: true } } } }),
    prisma.progressionProfile.count(),
    prisma.xpEvent.count(),
    prisma.trophyAward.count({ where: { revokedAt: null } }),
  ]);
  return {
    now: now.toISOString(),
    settings: { ...cfg, disabledFeatures: [...cfg.disabledFeatures], historyLog: cfg.historyLog.map(({ by: _by, ...h }) => h) },
    rules: [...rules.values()]
      .filter((r) => viewer.canFinance || !r.def.financial)
      .map((r) => ({
        key: r.def.key,
        label: r.def.label,
        source: r.def.source,
        financial: r.def.financial,
        reversible: r.def.reversible,
        defaultPoints: r.def.points,
        points: r.points,
        defaultCap: r.def.weeklyCap,
        weeklyCap: r.weeklyCap,
        enabled: r.enabled,
        diminishAfter: r.def.diminishAfter,
        configurable: !['challenge.reward', 'goal.reward', 'trophy.award'].includes(r.def.key),
      })),
    challenges: challenges.filter((c) => viewer.canFinance || !(c.metric in METRICS && METRICS[c.metric as MetricKey].financial)),
    goals: await Promise.all(
      goals
        .filter((g) => viewer.canFinance || !isFinancialClanMetric(g.metric))
        .map((g) => goalProgress(prisma, g, cfg.minAttendeesForXp, now)),
    ),
    seasons,
    counts: { members, events, trophies },
    failedNotices: await failedNotices(prisma),
  };
}

/** Notifications en échec définitif : type, cause expliquée, date, reprises. Aucun nom de membre ni donnée financière. */
async function failedNotices(prisma: PrismaClient) {
  const rows = await prisma.progressionNotice.findMany({
    where: { status: 'ERROR' },
    orderBy: { failedAt: 'desc' },
    take: 30,
    select: { id: true, kind: true, failureReason: true, failedAt: true, retries: true, createdAt: true },
  });
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    reason: r.failureReason ?? 'attempts_exhausted',
    failedAt: (r.failedAt ?? r.createdAt).toISOString(),
    retries: r.retries,
  }));
}

export async function recentAwards(prisma: PrismaClient, take = 50, viewer: { canFinance: boolean } = { canFinance: false }) {
  const fin = viewer.canFinance ? {} : await financialEventFilter(prisma);
  const rows = await prisma.xpEvent.findMany({ where: fin, orderBy: { createdAt: 'desc' }, take: Math.min(take, 200) });
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.userId))] } },
    select: { id: true, username: true, globalName: true },
  });
  const name = new Map(users.map((u) => [u.id, u.globalName ?? u.username]));
  const reversed = new Set(
    (await prisma.xpEvent.findMany({ where: { reversesId: { in: rows.map((r) => r.id) } }, select: { reversesId: true } })).map(
      (r) => r.reversesId,
    ),
  );
  return rows.map((r) => ({
    id: r.id,
    at: r.createdAt.toISOString(),
    member: name.get(r.userId) ?? '—',
    userId: r.userId,
    rule: XP_RULES.find((x) => x.key === r.ruleKey)?.label ?? r.ruleKey,
    kind: r.kind,
    points: r.points,
    reason: r.reason,
    reversed: reversed.has(r.id),
    reversible: r.kind === 'AWARD' && !reversed.has(r.id),
  }));
}

export interface AbuseFlag {
  code: 'velocity' | 'ops_burst' | 'manual_by_actor' | 'reversal_pattern' | 'self_benefit';
  userId: string | null;
  label: string;
  detail: string;
}
/** Détection simple et explicable (aucun apprentissage automatique) : signale, ne sanctionne jamais. */
export async function detectAbuse(
  prisma: PrismaClient,
  now: Date = new Date(),
  viewer: { canFinance: boolean } = { canFinance: false },
): Promise<AbuseFlag[]> {
  const flags: AbuseFlag[] = [];
  const fin = viewer.canFinance ? {} : await financialEventFilter(prisma);
  const day = new Date(now.getTime() - 86_400_000);
  const month = new Date(now.getTime() - 30 * 86_400_000);
  const fast = await prisma.xpEvent.groupBy({
    by: ['userId'],
    where: { ...fin, kind: 'AWARD', occurredAt: { gte: day }, ruleKey: { notIn: ['trophy.award', 'goal.reward', 'challenge.reward'] } },
    _sum: { points: true },
  });
  for (const r of fast)
    if ((r._sum.points ?? 0) > 500)
      flags.push({ code: 'velocity', userId: r.userId, label: 'Gain très rapide', detail: `${r._sum.points} points en 24 h.` });
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const burst = await prisma.xpEvent.groupBy({
    by: ['userId'],
    where: { ruleKey: 'event.attended', kind: 'AWARD', occurredAt: { gte: weekAgo } },
    _count: { _all: true },
  });
  for (const r of burst)
    if (r._count._all >= 8)
      flags.push({
        code: 'ops_burst',
        userId: r.userId,
        label: 'Nombre inhabituel d’opérations',
        detail: `${r._count._all} opérations en 7 jours.`,
      });
  // Règle ou défi modifié par un administrateur qui figurait lui-même parmi les bénéficiaires (confirmé en connaissance de cause) : signalé, jamais bloqué.
  const selfBenefit = await prisma.auditLog.count({
    where: {
      action: { in: ['progression.rule_changed', 'progression.challenge_created', 'progression.challenge_updated'] },
      createdAt: { gte: month },
    },
  });
  if (selfBenefit > 0) {
    const rows = await prisma.auditLog.findMany({
      where: {
        action: { in: ['progression.rule_changed', 'progression.challenge_created', 'progression.challenge_updated'] },
        createdAt: { gte: month },
      },
      select: { details: true },
      take: 200,
    });
    const n = rows.filter((r) => (r.details as { actorIncluded?: boolean } | null)?.actorIncluded === true).length;
    if (n > 0)
      flags.push({
        code: 'self_benefit',
        userId: null,
        label: 'Règle ou défi favorable à son auteur',
        detail: `${n} modification(s) en 30 jours par un administrateur figurant parmi les bénéficiaires (confirmées et journalisées).`,
      });
  }
  const manual = await prisma.xpEvent.groupBy({
    by: ['actorDiscordId'],
    where: { ...fin, kind: 'MANUAL', createdAt: { gte: weekAgo } },
    _count: { _all: true },
  });
  for (const r of manual)
    if (r.actorDiscordId && r._count._all >= 10)
      flags.push({
        code: 'manual_by_actor',
        userId: null,
        label: 'Nombreux ajustements manuels',
        detail: `${r._count._all} ajustements en 7 jours par un même administrateur.`,
      });
  const rev = await prisma.xpEvent.groupBy({
    by: ['userId'],
    where: { ...fin, kind: 'REVERSAL', createdAt: { gte: month } },
    _count: { _all: true },
  });
  for (const r of rev)
    if (r._count._all >= 5)
      flags.push({
        code: 'reversal_pattern',
        userId: r.userId,
        label: 'Corrections répétées',
        detail: `${r._count._all} corrections en 30 jours.`,
      });
  return flags;
}

export async function adminResync(prisma: PrismaClient, actor: ProgressionActor, now: Date = new Date()) {
  const r = await syncGlobal(prisma, now, { force: true, limit: 500 });
  await writeAudit(prisma, {
    category: 'SYSTEM',
    action: 'progression.resync',
    actorDiscordId: actor.discordId,
    actorName: actor.name,
    targetType: 'ProgressionSettings',
    targetId: '1',
    details: { users: r.users },
  });
  return r;
}

// ---------------------------------------------------------------------------------------------------------- saisons (consultation)
export interface SeasonView {
  id: string;
  number: number;
  name: string;
  status: string;
  startsAt: string;
  endsAt: string | null;
  mine: { rank: number; xp: number; level: number } | null;
  /** Podium : uniquement les membres qui ont choisi la visibilité « Clan ». */
  podium: { rank: number; userId: string; name: string; xp: number }[];
}
/** Saisons passées et en cours : la saison est une couche SÉPARÉE de la progression permanente (jamais de remise à zéro des trophées ni de l'expérience globale). */
export async function getSeasons(prisma: PrismaClient, viewer: Viewer): Promise<{ enabled: boolean; seasons: SeasonView[] }> {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled || !cfg.seasonsEnabled) return { enabled: false, seasons: [] };
  const seasons = await prisma.season.findMany({ orderBy: { number: 'desc' }, take: 12 });
  const clanIds = (await prisma.progressionProfile.findMany({ where: { visibility: 'CLAN' }, select: { userId: true } })).map(
    (p) => p.userId,
  );
  const visible = new Set(
    (await prisma.user.findMany({ where: { id: { in: clanIds }, inGuild: true }, select: { id: true } })).map((u) => u.id),
  );
  const fin = viewer.canFinance ? null : await financialEventFilter(prisma);
  const out: SeasonView[] = [];
  for (const s of seasons) {
    const results = await prisma.seasonResult.findMany({ where: { seasonId: s.id }, orderBy: [{ rank: 'asc' }, { userId: 'asc' }] });
    const mine = results.find((r) => r.userId === viewer.userId);
    let ranked = results.filter((r) => visible.has(r.userId)).map((r) => ({ userId: r.userId, rank: r.rank, xp: r.xp }));
    if (fin) {
      // Sans droit sur les finances : points et rang recalculés sur l'expérience PUBLIQUE (jamais l'expérience financière figée à la clôture).
      const sums = await prisma.xpEvent.groupBy({
        by: ['userId'],
        where: { seasonId: s.id, userId: { in: ranked.map((r) => r.userId) }, ...fin },
        _sum: { points: true },
      });
      const pub = new Map(sums.map((r) => [r.userId, Math.max(0, r._sum.points ?? 0)]));
      const list = ranked
        .map((r) => ({ userId: r.userId, xp: pub.get(r.userId) ?? 0 }))
        .filter((r) => r.xp > 0)
        .sort((a, b) => b.xp - a.xp || a.userId.localeCompare(b.userId));
      ranked = list.map((r, i) => ({ ...r, rank: i > 0 && list[i - 1]!.xp === r.xp ? 0 : i + 1 }));
      for (let i = 0; i < ranked.length; i++) if (ranked[i]!.rank === 0) ranked[i]!.rank = ranked[i - 1]!.rank;
    }
    const top = ranked.slice(0, 3);
    const users = await prisma.user.findMany({
      where: { id: { in: top.map((t) => t.userId) } },
      select: { id: true, username: true, globalName: true },
    });
    const nm = new Map(users.map((u) => [u.id, u.globalName ?? u.username]));
    out.push({
      id: s.id,
      number: s.number,
      name: s.name,
      status: s.status,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt?.toISOString() ?? null,
      mine: mine ? { rank: mine.rank, xp: mine.xp, level: mine.level } : null,
      podium: top.map((t) => ({ rank: t.rank, userId: t.userId, name: nm.get(t.userId) ?? 'Membre', xp: t.xp })),
    });
  }
  return { enabled: true, seasons: out };
}
