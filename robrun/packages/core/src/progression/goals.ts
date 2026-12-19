import type { Db, PrismaClient } from '@robrun/db';
import { CLAN_METRICS, type ClanMetricKey } from './catalog';
import { loadConfig } from './engine';

/** Valeur d'une mesure du clan sur [from, to[ — calculée à la demande depuis les tables sources (jamais copiée, jamais financière en montant). */
export async function clanMetricValue(
  db: Db,
  metric: string,
  from: Date,
  to: Date | null,
  minAttendees: number,
  /** Lecture seule (bot) : l'Académie n'est pas lisible par son rôle PostgreSQL → lue dans le registre d'expérience écrit par le site. */
  fromLedger = false,
): Promise<number> {
  const range = { gte: from, ...(to && { lt: to }) };
  switch (metric as ClanMetricKey) {
    case 'clan_events_attended':
    case 'clan_departures': {
      const departures = metric === 'clan_departures';
      const parts = await db.clanEventParticipation.findMany({
        where: {
          attendance: 'ATTENDED',
          event: {
            status: 'OPEN',
            endsAt: { lte: new Date() },
            startsAt: range,
            ...(departures && { wipe: { is: { status: { not: 'CANCELLED' } } } }),
          },
        },
        select: { eventId: true },
      });
      const perEvent = new Map<string, number>();
      for (const p of parts) perEvent.set(p.eventId, (perEvent.get(p.eventId) ?? 0) + 1);
      // Même règle que l'expérience individuelle : une opération compte si au moins `minAttendees` présences réelles y figurent.
      let n = 0;
      for (const c of perEvent.values()) if (c >= minAttendees) n += c;
      return n;
    }
    case 'clan_academy_modules':
      if (fromLedger) return db.xpEvent.count({ where: { ruleKey: 'academy.module', kind: 'AWARD', occurredAt: range } });
      return db.academyProgress.count({ where: { completedAt: range } });
    case 'clan_members_trained': {
      if (fromLedger) {
        const led = await db.xpEvent.findMany({
          where: { ruleKey: 'academy.module', kind: 'AWARD', occurredAt: range },
          distinct: ['userId'],
          select: { userId: true },
        });
        return led.length;
      }
      const rows = await db.academyProgress.findMany({ where: { completedAt: range }, distinct: ['userId'], select: { userId: true } });
      return rows.length;
    }
    case 'clan_contributions': {
      // NOMBRE de « jours de contribution » (un membre = au plus un par jour du clan, anti-fractionnement) : aucun montant n'est lu.
      const rows = await db.contribution.findMany({
        where: { kind: 'CONTRIBUTION', status: 'ACTIVE', contributedAt: range },
        select: { memberDiscordId: true, contributedAt: true },
      });
      const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
      return new Set(rows.map((r) => `${r.memberDiscordId}:${fmt.format(r.contributedAt)}`)).size;
    }
    default:
      return 0;
  }
}

export const isFinancialClanMetric = (metric: string): boolean =>
  metric in CLAN_METRICS ? CLAN_METRICS[metric as ClanMetricKey].financial : false;

export interface GoalProgress {
  id: string;
  title: string;
  description: string;
  metric: string;
  financial: boolean;
  target: number;
  value: number;
  stages: { at: number; label: string; reached: boolean }[];
  rewardXp: number;
  startsAt: Date;
  endsAt: Date | null;
  completedAt: Date | null;
  state: 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
  /** Membres récompensés (objectif atteint) : identifiants, filtrés par l'appelant selon la visibilité de chacun. */
  helpers?: string[];
}

export async function goalProgress(
  db: Db,
  g: Awaited<ReturnType<Db['collectiveGoal']['findMany']>>[number],
  minAttendees: number,
  now: Date,
  fromLedger = false,
): Promise<GoalProgress> {
  const value =
    g.completedAt && g.finalValue !== null
      ? g.finalValue
      : await clanMetricValue(db, g.metric, g.startsAt, g.endsAt && g.endsAt < now ? g.endsAt : null, minAttendees, fromLedger);
  const stages = ((g.stages as unknown as { at: number; label: string }[] | null) ?? []).map((s) => ({ ...s, reached: value >= s.at }));
  return {
    id: g.id,
    title: g.title,
    description: g.description,
    metric: g.metric,
    financial: isFinancialClanMetric(g.metric),
    target: g.target,
    value: Math.min(value, g.target * 10),
    stages,
    rewardXp: g.rewardXp,
    startsAt: g.startsAt,
    endsAt: g.endsAt,
    completedAt: g.completedAt,
    state: g.completedAt ? 'COMPLETED' : g.endsAt && g.endsAt < now ? 'EXPIRED' : 'ACTIVE',
  };
}

/**
 * Évalue les objectifs actifs : un objectif atteint est marqué (une seule fois, de façon atomique) et une annonce facultative est mise en file.
 * Aucun effet sur la banque ni sur les finances : seuls des NOMBRES sont lus.
 */
export async function evaluateGoals(prisma: PrismaClient, now: Date = new Date()): Promise<string[]> {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled || cfg.disabledFeatures.has('goals')) return [];
  const goals = await prisma.collectiveGoal.findMany({ where: { active: true, completedAt: null, startsAt: { lte: now } } });
  const done: string[] = [];
  for (const g of goals) {
    if (g.endsAt && g.endsAt < now) continue; // expiré : jamais « atteint » après coup
    const value = await clanMetricValue(prisma, g.metric, g.startsAt, g.endsAt, cfg.minAttendeesForXp);
    if (value < g.target) continue;
    const r = await prisma.collectiveGoal.updateMany({
      where: { id: g.id, completedAt: null },
      data: { completedAt: now, finalValue: value },
    });
    if (r.count !== 1) continue; // un autre processus l'a déjà marqué
    done.push(g.id);
    if (cfg.notifyGoals && cfg.notifyChannelId && !isFinancialClanMetric(g.metric)) {
      const exists = await prisma.progressionNotice.findFirst({ where: { kind: 'GOAL', ref: g.id }, select: { id: true } });
      if (!exists) await prisma.progressionNotice.create({ data: { kind: 'GOAL', userId: null, ref: g.id, payload: { title: g.title } } });
    }
  }
  return done;
}
