import { monthRange, zonedMidnight, zonedParts } from '../contributions/period';
import { readBotStatus } from '../bot-status/heartbeat';
import { goalProgress } from '../progression/goals';
import { isFinancialClanMetric } from '../progression/goals';
import { loadConfig } from '../progression/engine';
import { financialEventFilter } from '../progression/service';
import { POLL_TEMPLATES, type PollTemplate } from './catalogue-extra';
import { AUTOMATION_COLORS, buildEmbedMessage, safe } from './message';
import { MS } from './schedule';
import type { Builder, BuildEnv, BuildResult } from './reports';

/**
 * SMART AUTOPILOT (13.7.7) — constructeurs des automatisations ajoutées au catalogue. LECTURE SEULE : nombres agrégés uniquement, jamais
 * de contenu de message, de ticket ou de candidature ; seuls les classements de progression nomment des membres (expérience PUBLIQUE,
 * visibilité « Clan », exactement comme le site). Chaque constructeur répond « rien à signaler » plutôt que d'inventer.
 */
const NOTHING: BuildResult = { kind: 'skip', code: 'nothing_to_report' };
const send = (
  body: Extract<BuildResult, { kind: 'send' }>['body'],
  summary: Record<string, string | number | boolean> = {},
): BuildResult => ({ kind: 'send', body, marks: [], incidentIds: [], summary });
const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n);

/** Mois civil PRÉCÉDENT l'instant (heure du clan). */
export function previousMonth(at: Date): { from: Date; to: Date; label: string } {
  const p = zonedParts(at, 'Europe/Paris');
  const prev = p.m === 1 ? { y: p.y - 1, m: 12 } : { y: p.y, m: p.m - 1 };
  const from = zonedMidnight(prev.y, prev.m, 1);
  const to = monthRange(at).from;
  const label = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(
    new Date(from.getTime() + 12 * 3_600_000),
  );
  return { from, to, label };
}

// ------------------------------------------------------------------------------------------------------------ rapport mensuel
const clanMonthlyReport: Builder = async (env) => {
  const { from, to, label } = previousMonth(env.occurrence);
  const [stats, events, tickets, applications] = await Promise.all([
    env.db.communityStatDaily.groupBy({
      by: ['metric'],
      where: {
        scopeId: 'guild',
        metric: { in: ['join', 'leave', 'tickets_opened', 'tickets_closed', 'applications'] },
        day: { gte: from, lt: to },
      },
      _sum: { value: true },
    }),
    env.db.clanEvent.findMany({
      where: { startsAt: { gte: from, lt: to }, status: { not: 'CANCELLED' } },
      select: { participations: { select: { attendance: true } } },
    }),
    env.db.ticket.count({ where: { createdAt: { gte: from, lt: to }, category: { confidential: false } } }),
    env.db.application.count({ where: { createdAt: { gte: from, lt: to } } }),
  ]);
  const sum = (m: string) => stats.find((r) => r.metric === m)?._sum.value ?? 0;
  const attended = events.reduce((n, e) => n + e.participations.filter((p) => p.attendance === 'ATTENDED').length, 0);
  const joins = sum('join');
  const leaves = sum('leave');
  if (joins + leaves + events.length + tickets + applications === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: `Rapport du clan — ${label}`,
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: 'Nombres agrégés du mois écoulé. Aucun nom, aucun message, aucun montant.',
      fields: [
        { name: 'Arrivées / départs', value: `${fmt(joins)} / ${fmt(leaves)}`, inline: true },
        { name: 'Opérations tenues', value: fmt(events.length), inline: true },
        { name: 'Présences validées', value: fmt(attended), inline: true },
        { name: 'Tickets ouverts', value: fmt(tickets), inline: true },
        { name: 'Candidatures reçues', value: fmt(applications), inline: true },
      ],
    }),
    { joins, leaves, events: events.length, attended, tickets, applications },
  );
};

// ------------------------------------------------------------------------------------------------------------- classements
async function xpBoard(env: BuildEnv, from: Date, to: Date, title: string): Promise<BuildResult> {
  const cfg = await loadConfig(env.db);
  if (!cfg.enabled || !cfg.rankingsEnabled) return NOTHING;
  const top = Math.min(15, Math.max(3, num(env.cfg.params.top, 10)));
  const profiles = await env.db.progressionProfile.findMany({ where: { visibility: 'CLAN' }, select: { userId: true } });
  const present = await env.db.user.findMany({
    where: { id: { in: profiles.map((p) => p.userId) }, inGuild: true },
    select: { id: true, username: true, globalName: true },
  });
  if (present.length === 0) return NOTHING;
  const fin = await financialEventFilter(env.db);
  const rows = await env.db.xpEvent.groupBy({
    by: ['userId'],
    where: { userId: { in: present.map((u) => u.id) }, occurredAt: { gte: from, lt: to }, ...fin },
    _sum: { points: true },
  });
  const ranked = rows
    .map((r) => ({ id: r.userId, value: Math.max(0, r._sum.points ?? 0) }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  if (ranked.length === 0) return NOTHING;
  const names = new Map(present.map((u) => [u.id, safe(u.globalName ?? u.username, 40)]));
  const lines = ranked.slice(0, top).map((r, i) => {
    const rank = i > 0 && ranked[i - 1]!.value === r.value ? '=' : String(i + 1);
    return `**${rank}.** ${names.get(r.id) ?? 'Membre'} — ${fmt(r.value)} points`;
  });
  return send(
    buildEmbedMessage({
      title,
      color: AUTOMATION_COLORS.good,
      siteName: env.siteName,
      description: `${lines.join('\n')}\n\nExpérience publique seulement : les contributions financières ne comptent jamais. Seuls les membres qui ont choisi la visibilité « Clan » apparaissent.`,
    }),
    { listed: Math.min(top, ranked.length) },
  );
}

const leaderboardWeekly: Builder = (env) =>
  xpBoard(env, new Date(env.occurrence.getTime() - 7 * MS.DAY), env.occurrence, 'Classement de la semaine');
const leaderboardMonthly: Builder = (env) => {
  const { from, to, label } = previousMonth(env.occurrence);
  return xpBoard(env, from, to, `Classement — ${label}`);
};

// ------------------------------------------------------------------------------------------------------ objectifs collectifs
const collectiveGoalsSummary: Builder = async (env) => {
  const cfg = await loadConfig(env.db);
  if (!cfg.enabled || cfg.disabledFeatures.has('goals')) return NOTHING;
  const goals = await env.db.collectiveGoal.findMany({
    where: { active: true, completedAt: null, startsAt: { lte: env.now } },
    orderBy: { startsAt: 'asc' },
    take: 8,
  });
  const lines: string[] = [];
  for (const g of goals) {
    // Les objectifs financiers restent dans le suivi des contributions : ce message est visible de tout membre.
    if (isFinancialClanMetric(g.metric)) continue;
    const p = await goalProgress(env.db, g, cfg.minAttendeesForXp, env.now);
    const pct = g.target > 0 ? Math.min(100, Math.floor((p.value / g.target) * 100)) : 0;
    lines.push(`• **${safe(g.title, 80)}** — ${fmt(p.value)} / ${fmt(g.target)} (${pct} %)`);
  }
  if (lines.length === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: 'Objectifs collectifs du clan',
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: lines.join('\n'),
    }),
    { goals: lines.length },
  );
};

// ------------------------------------------------------------------------------------------------------- disponibilités
const availabilityCollection: Builder = async (env) => {
  const [declared, members] = await Promise.all([
    env.db.memberAvailability.findMany({
      distinct: ['userId'],
      where: { user: { inGuild: true, isBot: false } },
      select: { userId: true },
    }),
    env.db.user.count({ where: { inGuild: true, isBot: false } }),
  ]);
  if (members === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: 'Disponibilités : une minute pour les déclarer',
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: `${fmt(declared.length)} membre(s) sur ${fmt(members)} ont déjà indiqué leurs disponibilités. C’est facultatif : elles servent seulement à choisir de meilleurs créneaux d’opération, et seul l’état-major les consulte.`,
    }),
    { declared: declared.length, members },
  );
};

// --------------------------------------------------------------------------------------------------------------- sondage
const communityPoll: Builder = (env) => {
  return Promise.resolve(buildPoll(env));
};
const buildPoll = (env: BuildEnv): BuildResult => {
  const key = typeof env.cfg.params.template === 'string' ? env.cfg.params.template : 'activities';
  const tpl = POLL_TEMPLATES[(key in POLL_TEMPLATES ? key : 'activities') as PollTemplate];
  const hours = Math.min(168, Math.max(1, num(env.cfg.params.hours, 72)));
  const body = buildEmbedMessage({
    title: 'Sondage du clan',
    color: AUTOMATION_COLORS.info,
    siteName: env.siteName,
    description: `${tpl.question}\n\nVotez avec le sondage ci-dessous (${hours} h). Les votes sont visibles par les membres du salon.`,
  });
  return send(
    {
      ...body,
      poll: {
        question: { text: tpl.question },
        answers: tpl.answers.map((text) => ({ poll_media: { text } })),
        duration: hours,
        allow_multiselect: false,
        layout_type: 1,
      },
    },
    { template: key, hours },
  );
};

// ------------------------------------------------------------------------------------------------ fonctionnement du bot
const techBotReport: Builder = async (env) => {
  const from = new Date(env.occurrence.getTime() - 7 * MS.DAY);
  const [bot, runs, incidents, smart, findings] = await Promise.all([
    readBotStatus(env.db),
    env.db.automationRun.groupBy({
      by: ['status'],
      where: { kind: { not: 'TEST' }, createdAt: { gte: from } },
      _count: { _all: true },
    }),
    env.db.technicalIncident.count({ where: { openedAt: { gte: from } } }),
    env.db.automationSmart.count({ where: { OR: [{ autoStoppedAt: { not: null } }, { consecutiveFailures: { gt: 0 } }] } }),
    env.db.autopilotFinding.count({ where: { status: { in: ['OPEN', 'PREPARED'] } } }),
  ]);
  const count = (s: string) => runs.find((r) => r.status === s)?._count._all ?? 0;
  const stateLabel = bot.state === 'connected' ? 'Connecté' : bot.state === 'disconnected' ? 'Hors ligne' : 'Inconnu';
  return send(
    buildEmbedMessage({
      title: 'Fonctionnement du bot — 7 derniers jours',
      color: bot.state === 'connected' && incidents === 0 ? AUTOMATION_COLORS.good : AUTOMATION_COLORS.warn,
      siteName: env.siteName,
      fields: [
        { name: 'État actuel', value: stateLabel, inline: true },
        { name: 'Messages envoyés', value: fmt(count('SENT')), inline: true },
        { name: 'Échecs', value: fmt(count('FAILED')), inline: true },
        { name: 'Omis ou manqués', value: fmt(count('SKIPPED')), inline: true },
        { name: 'Incidents techniques', value: fmt(incidents), inline: true },
        { name: 'Automatisations à surveiller', value: fmt(smart), inline: true },
        { name: 'Constats SMART AUTOPILOT ouverts', value: fmt(findings), inline: true },
      ],
    }),
    { sent: count('SENT'), failed: count('FAILED'), incidents, findings },
  );
};

// ------------------------------------------------------------------------------------------------------------ recrutement
const recruitmentReview: Builder = async (env) => {
  const days = Math.min(31, Math.max(7, num(env.cfg.params.periodDays, 7)));
  const from = new Date(env.occurrence.getTime() - days * MS.DAY);
  const [received, decided, waiting, oldest] = await Promise.all([
    env.db.application.count({ where: { createdAt: { gte: from } } }),
    env.db.application.groupBy({ by: ['status'], where: { decidedAt: { gte: from } }, _count: { _all: true } }),
    env.db.application.count({ where: { status: { in: ['NEW', 'HOLD'] } } }),
    env.db.application.findFirst({
      where: { status: { in: ['NEW', 'HOLD'] } },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    }),
  ]);
  const delays = await env.db.application.findMany({
    where: { decidedAt: { gte: from } },
    select: { createdAt: true, decidedAt: true },
    take: 500,
  });
  if (received === 0 && waiting === 0 && decided.length === 0) return NOTHING;
  const n = (s: string) => decided.find((d) => d.status === s)?._count._all ?? 0;
  const avgH = delays.length
    ? Math.round(
        delays.reduce((t, d) => t + ((d.decidedAt?.getTime() ?? d.createdAt.getTime()) - d.createdAt.getTime()), 0) /
          delays.length /
          3_600_000,
      )
    : null;
  const oldestDays = oldest ? Math.floor((env.now.getTime() - oldest.createdAt.getTime()) / MS.DAY) : null;
  return send(
    buildEmbedMessage({
      title: `Recrutement — ${days} derniers jours`,
      color: oldestDays !== null && oldestDays >= 7 ? AUTOMATION_COLORS.warn : AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: 'Nombres seulement : le détail des candidatures se consulte dans le centre de recrutement du site.',
      fields: [
        { name: 'Reçues', value: fmt(received), inline: true },
        { name: 'Acceptées', value: fmt(n('ACCEPTED')), inline: true },
        { name: 'Refusées', value: fmt(n('REFUSED')), inline: true },
        { name: 'En attente', value: fmt(waiting), inline: true },
        { name: 'Délai moyen de réponse', value: avgH === null ? '—' : `${fmt(avgH)} h`, inline: true },
        { name: 'Plus ancienne en attente', value: oldestDays === null ? '—' : `${fmt(oldestDays)} jour(s)`, inline: true },
      ],
    }),
    { received, waiting },
  );
};

// ----------------------------------------------------------------------------------------------------------------- tickets
const ticketsSummary: Builder = async (env) => {
  const days = Math.min(31, Math.max(7, num(env.cfg.params.periodDays, 7)));
  const from = new Date(env.occurrence.getTime() - days * MS.DAY);
  const open = { category: { confidential: false } } as const;
  const [opened, closed, current, responses, perCategory] = await Promise.all([
    env.db.ticket.count({ where: { createdAt: { gte: from }, ...open } }),
    env.db.ticket.count({ where: { closedAt: { gte: from }, ...open } }),
    env.db.ticket.count({ where: { status: { not: 'CLOSED' }, ...open } }),
    env.db.ticket.findMany({
      where: { createdAt: { gte: from }, firstResponseAt: { not: null }, ...open },
      select: { createdAt: true, firstResponseAt: true },
      take: 1000,
    }),
    env.db.ticket.groupBy({ by: ['categoryId'], where: { createdAt: { gte: from }, ...open }, _count: { _all: true } }),
  ]);
  if (opened + closed + current === 0) return NOTHING;
  const cats = await env.db.ticketCategory.findMany({
    where: { id: { in: perCategory.map((c) => c.categoryId) }, confidential: false },
    select: { id: true, label: true },
  });
  const catName = new Map(cats.map((c) => [c.id, safe(c.label, 40)]));
  const avgMin = responses.length
    ? Math.round(
        responses.reduce((t, r) => t + ((r.firstResponseAt?.getTime() ?? r.createdAt.getTime()) - r.createdAt.getTime()), 0) /
          responses.length /
          60_000,
      )
    : null;
  const split = perCategory
    .sort((a, b) => b._count._all - a._count._all)
    .slice(0, 6)
    .map((c) => `• ${catName.get(c.categoryId) ?? 'Catégorie'} : ${fmt(c._count._all)}`)
    .join('\n');
  return send(
    buildEmbedMessage({
      title: `Tickets — ${days} derniers jours`,
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: 'Synthèse agrégée : catégories confidentielles exclues, aucun numéro ni contenu.',
      fields: [
        { name: 'Ouverts', value: fmt(opened), inline: true },
        { name: 'Clôturés', value: fmt(closed), inline: true },
        { name: 'En cours', value: fmt(current), inline: true },
        { name: 'Première réponse (moyenne)', value: avgMin === null ? '—' : `${fmt(avgMin)} min`, inline: true },
        ...(split ? [{ name: 'Par catégorie', value: split }] : []),
      ],
    }),
    { opened, closed, current },
  );
};

export const EXTRA_BUILDERS: Record<string, Builder> = {
  clan_monthly_report: clanMonthlyReport,
  leaderboard_weekly: leaderboardWeekly,
  leaderboard_monthly: leaderboardMonthly,
  collective_goals_summary: collectiveGoalsSummary,
  availability_collection: availabilityCollection,
  community_poll: communityPoll,
  tech_bot_report: techBotReport,
  community_recruitment_review: recruitmentReview,
  community_tickets_summary: ticketsSummary,
};
