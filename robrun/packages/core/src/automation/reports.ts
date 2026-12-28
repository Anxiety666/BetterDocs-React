import type { PrismaClient } from '@robrun/db';
import { formatAmountText, formatSignedAmountText } from '../contributions/format';
import { monthRange, weekRange } from '../contributions/period';
import { escapeMarkdown } from '../events/embed';
import { formatParis } from '../events/time';
import { RECRUIT_ROLE } from '../finance-roles';
import { getActiveSession } from '../sessions/active';
import { computeBalance, computeFlows, expenseOf, incomeOf, netOf } from '../treasury/summary';
import type { AutomationConfigView } from './config';
import type { AutomationError } from './constants';
import { buildEmbedMessage, AUTOMATION_COLORS, safe } from './message';
import { MS } from './schedule';
import type { DiscordMessageBody } from '../discord/types';
import { GAME_BUILDERS } from './game-reports';
import { EXTRA_BUILDERS } from './extra-reports';

/**
 * Constructeurs de messages : LECTURE SEULE. Chaque constructeur relit les données réelles AU MOMENT de l'envoi (jamais de copie
 * ancienne), ne publie que ce que l'audience du salon a le droit de voir, et renvoie `null` quand il n'y a rien à signaler.
 * Aucune écriture financière, aucun changement de rôle, aucune sanction : ces rapports informent, les humains décident.
 */
export interface BuildEnv {
  db: PrismaClient;
  now: Date;
  /** Instant planifié de l'exécution (stable : sert de borne aux périodes « N derniers jours »). */
  occurrence: Date;
  cfg: AutomationConfigView;
  siteName: string;
  /** « Exécuter maintenant » : envoi immédiat voulu, sans appliquer les filtres de fréquence. */
  manual?: boolean;
}

export type BuildResult =
  | { kind: 'send'; body: DiscordMessageBody; marks: string[]; incidentIds: string[]; summary: Record<string, string | number | boolean> }
  | { kind: 'skip'; code: AutomationError };
export type Builder = (env: BuildEnv) => Promise<BuildResult>;

const NOTHING: BuildResult = { kind: 'skip', code: 'nothing_to_report' };
const NO_SESSION: BuildResult = { kind: 'skip', code: 'no_session' };
const send = (
  body: DiscordMessageBody,
  summary: Record<string, string | number | boolean> = {},
  extra: { marks?: string[]; incidentIds?: string[] } = {},
): BuildResult => ({ kind: 'send', body, marks: extra.marks ?? [], incidentIds: extra.incidentIds ?? [], summary });

const big = (d: { toFixed: (n: number) => string } | null | undefined): bigint => (d ? BigInt(d.toFixed(0)) : 0n);
const amount = (n: bigint) => formatAmountText(n.toString());
const signed = (n: bigint) => formatSignedAmountText(n.toString());
const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const name = (u: { robPseudo: string | null; globalName: string | null; username: string }) =>
  safe(u.robPseudo ?? u.globalName ?? u.username, 40);
const percent = (part: bigint, total: bigint): string => (total <= 0n ? '—' : `${(part * 100n) / total} %`);
const MAX_LIST = 15;

function listOf(names: string[], extraLabel = 'autres'): string {
  const shown = names.slice(0, MAX_LIST).map((n) => `• ${n}`);
  if (names.length > MAX_LIST) shown.push(`… et ${names.length - MAX_LIST} ${extraLabel}`);
  return shown.join('\n');
}

// ------------------------------------------------------------------------------------------------------------ finances

const financeDaily: Builder = async (env) => {
  const session = await getActiveSession(env.db);
  if (!session) return NO_SESSION;
  const to = env.occurrence;
  const from = new Date(to.getTime() - 24 * 60 * MS.MIN);
  const f = await computeFlows(env.db, from, to, session.id);
  const bank = await computeBalance(env.db, null, session.id);
  return send(
    buildEmbedMessage({
      title: 'Bilan financier des dernières 24 heures',
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: `Session de jeu : ${safe(session.name)}`,
      fields: [
        { name: '🏦 Solde de la banque', value: bank ? amount(bank.balance) : 'Banque non initialisée', inline: false },
        { name: 'Rapporté', value: `${amount(incomeOf(f))}\n${f.contribInCount + f.collectiveInCount} opération(s)`, inline: true },
        { name: 'Dépensé', value: `${amount(expenseOf(f))}\n${f.playerOutCount + f.collectiveOutCount} opération(s)`, inline: true },
        { name: 'Variation', value: signed(netOf(f)), inline: true },
      ],
    }),
    { sessionId: session.id },
  );
};

const financeWeekly: Builder = async (env) => {
  const session = await getActiveSession(env.db);
  if (!session) return NO_SESSION;
  const to = env.occurrence;
  const mid = new Date(to.getTime() - 7 * MS.DAY);
  const start = new Date(to.getTime() - 14 * MS.DAY);
  const [cur, prev] = await Promise.all([computeFlows(env.db, mid, to, session.id), computeFlows(env.db, start, mid, session.id)]);
  const bank = await computeBalance(env.db, null, session.id);
  const evolution = (a: bigint, b: bigint) =>
    b === 0n ? (a === 0n ? '=' : 'nouveau') : `${a >= b ? '+' : '−'}${((a >= b ? a - b : b - a) * 100n) / b} %`;
  return send(
    buildEmbedMessage({
      title: 'Rapport financier hebdomadaire',
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: `Session de jeu : ${safe(session.name)} · 7 derniers jours comparés aux 7 précédents`,
      fields: [
        { name: '🏦 Solde de la banque', value: bank ? amount(bank.balance) : 'Banque non initialisée', inline: false },
        {
          name: 'Rapporté',
          value: `${amount(incomeOf(cur))}\n${evolution(incomeOf(cur), incomeOf(prev))} vs semaine précédente`,
          inline: true,
        },
        {
          name: 'Dépensé',
          value: `${amount(expenseOf(cur))}\n${evolution(expenseOf(cur), expenseOf(prev))} vs semaine précédente`,
          inline: true,
        },
        { name: 'Variation', value: `${signed(netOf(cur))}\nSemaine précédente : ${signed(netOf(prev))}`, inline: true },
      ],
    }),
    { sessionId: session.id },
  );
};

const treasuryTrend: Builder = async (env) => {
  const session = await getActiveSession(env.db);
  if (!session) return NO_SESSION;
  const days = Number(env.cfg.params.days ?? 7);
  const to = env.occurrence;
  const from = new Date(to.getTime() - days * MS.DAY);
  const [start, end, flows] = await Promise.all([
    computeBalance(env.db, from, session.id),
    computeBalance(env.db, to, session.id),
    computeFlows(env.db, from, to, session.id),
  ]);
  if (!end) return NOTHING;
  const delta = start ? end.balance - start.balance : null;
  return send(
    buildEmbedMessage({
      title: `Évolution de la trésorerie sur ${days} jours`,
      color: delta !== null && delta < 0n ? AUTOMATION_COLORS.warn : AUTOMATION_COLORS.good,
      siteName: env.siteName,
      description: `Session de jeu : ${safe(session.name)}. Solde calculé à partir des opérations enregistrées (ce n’est pas le solde réel du jeu).`,
      fields: [
        { name: 'Début de période', value: start ? amount(start.balance) : '—', inline: true },
        { name: 'Fin de période', value: amount(end.balance), inline: true },
        { name: 'Variation', value: delta === null ? '—' : signed(delta), inline: true },
        { name: 'Rapporté', value: amount(incomeOf(flows)), inline: true },
        { name: 'Dépensé', value: amount(expenseOf(flows)), inline: true },
      ],
    }),
    { sessionId: session.id },
  );
};

/** Période d'objectif : semaine/mois civils (heure de Paris) ou toute la session. */
function goalPeriod(period: string, now: Date, sessionStart: Date): { from: Date; to: Date | null } {
  if (period === 'WEEK') return weekRange(now);
  if (period === 'MONTH') return monthRange(now);
  return { from: sessionStart, to: null };
}

async function earnedByMember(db: PrismaClient, sessionId: string, from: Date, to: Date | null): Promise<Map<string, bigint>> {
  const rows = await db.contribution.groupBy({
    by: ['memberDiscordId'],
    where: { sessionId, status: 'ACTIVE', kind: 'CONTRIBUTION', contributedAt: { gte: from, ...(to ? { lt: to } : {}) } },
    _sum: { amount: true },
  });
  return new Map(rows.map((r) => [r.memberDiscordId, big(r._sum.amount)]));
}

const topContributors: Builder = async (env) => {
  const session = await getActiveSession(env.db);
  if (!session) return NO_SESSION;
  const p = String(env.cfg.params.period ?? 'week');
  const range =
    p === 'month' ? monthRange(env.now) : p === 'session' ? { from: new Date(session.startedAt), to: null } : weekRange(env.now);
  const per = await earnedByMember(env.db, session.id, range.from, range.to);
  const ranked = [...per.entries()]
    .filter(([, v]) => v > 0n)
    .sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] > b[1] ? -1 : 1))
    .slice(0, num(env.cfg.params.topN, 5));
  if (ranked.length === 0) return NOTHING;
  const users = await env.db.user.findMany({
    where: { discordId: { in: ranked.map(([id]) => id) } },
    select: { discordId: true, username: true, globalName: true, robPseudo: true },
  });
  const byId = new Map(users.map((u) => [u.discordId, u]));
  const label = p === 'month' ? 'du mois' : p === 'session' ? 'de la session' : 'de la semaine';
  const medals = ['🥇', '🥈', '🥉'];
  const lines = ranked.map(
    ([id, v], i) => `${medals[i] ?? `**${i + 1}.**`} ${byId.has(id) ? name(byId.get(id)!) : 'Ancien membre'} — **${amount(v)}**`,
  );
  return send(
    buildEmbedMessage({
      title: `Meilleures contributions ${label}`,
      color: AUTOMATION_COLORS.good,
      siteName: env.siteName,
      description: `Session de jeu : ${safe(session.name)}\n\n${lines.join('\n')}`,
    }),
    { sessionId: session.id, listed: ranked.length },
  );
};

interface GoalProgress {
  goal: { id: string; scope: string; roleId: string | null; period: string; targetAmount: bigint };
  period: { from: Date; to: Date | null };
  /** Membres concernés, avec leur total sur la période. */
  members: { discordId: string; user: { robPseudo: string | null; globalName: string | null; username: string }; earned: bigint }[];
  collectiveEarned: bigint;
}

async function loadGoalProgress(env: BuildEnv, sessionId: string, sessionStart: Date): Promise<GoalProgress[]> {
  const goals = await env.db.contributionGoal.findMany({ where: { active: true }, orderBy: { createdAt: 'asc' } });
  const out: GoalProgress[] = [];
  for (const g of goals) {
    const period = goalPeriod(g.period, env.now, sessionStart);
    const per = await earnedByMember(env.db, sessionId, period.from, period.to);
    const collectiveEarned = [...per.values()].reduce((a, b) => a + b, 0n);
    let members: GoalProgress['members'] = [];
    if (g.scope === 'ROLE' && g.roleId) {
      const users = await env.db.user.findMany({
        where: { inGuild: true, roleIds: { has: g.roleId } },
        select: { discordId: true, username: true, globalName: true, robPseudo: true },
      });
      members = users.map((u) => ({ discordId: u.discordId, user: u, earned: per.get(u.discordId) ?? 0n }));
    }
    out.push({ goal: { ...g, targetAmount: big(g.targetAmount) }, period, members, collectiveEarned });
  }
  return out;
}

const periodLabel = (p: string) => (p === 'WEEK' ? 'cette semaine' : p === 'MONTH' ? 'ce mois-ci' : 'cette session');

const goalsReport: Builder = async (env) => {
  const session = await getActiveSession(env.db);
  if (!session) return NO_SESSION;
  const progress = await loadGoalProgress(env, session.id, new Date(session.startedAt));
  if (progress.length === 0) return NOTHING;
  const names = env.cfg.params.listMembers === true;
  const lines: string[] = [];
  for (const p of progress) {
    const t = p.goal.targetAmount;
    if (p.goal.scope === 'COLLECTIVE') {
      lines.push(
        `**Objectif collectif ${periodLabel(p.goal.period)}** : ${amount(p.collectiveEarned)} / ${amount(t)} (${percent(p.collectiveEarned, t)})`,
      );
    } else {
      const reached = p.members.filter((m) => m.earned >= t).length;
      lines.push(
        `**Rôle <@&${p.goal.roleId}> ${periodLabel(p.goal.period)}** : ${reached} membre(s) sur ${p.members.length} ont atteint ${amount(t)}`,
      );
      const late = p.members.filter((m) => m.earned < t).map((m) => name(m.user));
      if (names && late.length) lines.push(listOf(late, 'autres en retard'));
    }
  }
  return send(
    buildEmbedMessage({
      title: 'Suivi des objectifs de contribution',
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: `Session de jeu : ${safe(session.name)}\n\n${lines.join('\n')}`,
    }),
    { sessionId: session.id, goals: progress.length },
  );
};

const goalsReminders: Builder = async (env) => {
  const session = await getActiveSession(env.db);
  if (!session) return NO_SESSION;
  const progress = await loadGoalProgress(env, session.id, new Date(session.startedAt));
  const threshold = num(env.cfg.params.fromPercentElapsed, 50);
  const selected = new Set(env.cfg.roleIds);
  const ids = new Set<string>();
  const marks: string[] = [];
  const keys = new Set(
    (await env.db.automationItemMark.findMany({ where: { automationKey: 'goals_reminders' }, select: { itemKey: true } })).map(
      (m) => m.itemKey,
    ),
  );
  for (const p of progress) {
    if (p.goal.scope !== 'ROLE' || !p.goal.roleId || !selected.has(p.goal.roleId)) continue;
    const { from, to } = p.period;
    const elapsed = to ? Math.floor(((env.now.getTime() - from.getTime()) * 100) / (to.getTime() - from.getTime())) : 100;
    if (elapsed < threshold) continue;
    for (const m of p.members) {
      if (m.earned >= p.goal.targetAmount) continue;
      // Un rappel par membre, par objectif et par période : jamais deux fois la même semaine/le même mois.
      const itemKey = `goal:${p.goal.id}:${from.toISOString()}:${m.discordId}`;
      if (keys.has(itemKey) || ids.has(m.discordId)) continue;
      if (ids.size >= 25) continue; // le reste sera rappelé à l'exécution suivante (non marqué)
      ids.add(m.discordId);
      marks.push(itemKey);
    }
  }
  if (ids.size === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: 'Rappel : objectif de contribution',
      color: AUTOMATION_COLORS.warn,
      siteName: env.siteName,
      description:
        'Votre objectif de contribution n’est pas encore atteint. Consultez votre fiche sur le site pour voir où vous en êtes. Aucune sanction n’est liée à ce rappel.',
      mentionUserIds: [...ids],
    }),
    { sessionId: session.id, reminded: ids.size },
    { marks },
  );
};

interface Withdrawal {
  id: string;
  amount: bigint;
  at: Date;
  label: string;
}

const financeAlerts: Builder = async (env) => {
  const session = await getActiveSession(env.db);
  if (!session) return NO_SESSION;
  const [fromPlayers, fromBank] = await Promise.all([
    env.db.contribution.findMany({
      where: { sessionId: session.id, status: 'ACTIVE', kind: 'EXPENSE' },
      orderBy: { recordedAt: 'desc' },
      take: 120,
      select: { id: true, amount: true, recordedAt: true },
    }),
    env.db.treasuryEntry.findMany({
      where: { sessionId: session.id, status: 'ACTIVE', kind: 'EXPENSE', direction: 'OUT' },
      orderBy: { recordedAt: 'desc' },
      take: 120,
      select: { id: true, amount: true, recordedAt: true },
    }),
  ]);
  const all: Withdrawal[] = [
    ...fromPlayers.map((r) => ({ id: `p:${r.id}`, amount: big(r.amount), at: r.recordedAt, label: 'Dépense pour un joueur' })),
    ...fromBank.map((r) => ({ id: `b:${r.id}`, amount: big(r.amount), at: r.recordedAt, label: 'Retrait de la banque' })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const horizon = env.now.getTime() - MS.DAY;
  const marked = new Set(
    (await env.db.automationItemMark.findMany({ where: { automationKey: 'finance_alerts' }, select: { itemKey: true } })).map(
      (m) => m.itemKey,
    ),
  );
  const threshold =
    typeof env.cfg.params.largeWithdrawal === 'string' && env.cfg.params.largeWithdrawal ? BigInt(env.cfg.params.largeWithdrawal) : null;
  const factor = BigInt(num(env.cfg.params.unusualFactor, 0));
  const flagged: { w: Withdrawal; why: string }[] = [];
  all.forEach((w, index) => {
    if (w.at.getTime() < horizon || marked.has(`w:${w.id}`)) return;
    const older = all.slice(index + 1, index + 101);
    const reasons: string[] = [];
    if (threshold !== null && w.amount >= threshold) reasons.push(`au-dessus du seuil de ${amount(threshold)}`);
    if (factor > 0n && older.length >= 10) {
      const avg = older.reduce((a, b) => a + b.amount, 0n) / BigInt(older.length);
      if (avg > 0n && w.amount > avg * factor) reasons.push(`plus de ${factor} fois la moyenne habituelle (${amount(avg)})`);
    }
    if (reasons.length) flagged.push({ w, why: reasons.join(' et ') });
  });
  if (flagged.length === 0) return NOTHING;
  const shown = flagged.slice(0, 10);
  return send(
    buildEmbedMessage({
      title: flagged.length > 1 ? `${flagged.length} retraits à vérifier` : 'Retrait à vérifier',
      color: AUTOMATION_COLORS.alert,
      siteName: env.siteName,
      description: `Session de jeu : ${safe(session.name)}. Ce message informe seulement : rien n’est bloqué ni annulé.`,
      fields: shown.map(({ w, why }) => ({
        name: `${w.label} — ${amount(w.amount)}`,
        value: `${escapeMarkdown(why)}\nRéférence \`${w.id.slice(-10).replace(/[^A-Za-z0-9_-]/g, '')}\` · ${formatParis(w.at)}`,
      })),
    }),
    { sessionId: session.id, flagged: flagged.length },
    { marks: shown.map(({ w }) => `w:${w.id}`) },
  );
};

// ------------------------------------------------------------------------------------------------------------ membres

const inRoles = (cfg: AutomationConfigView) => (cfg.roleIds.length ? { roleIds: { hasSome: cfg.roleIds } } : {});

const neverLogged: Builder = async (env) => {
  const graceDays = num(env.cfg.params.graceDays, 7);
  const before = new Date(env.now.getTime() - graceDays * MS.DAY);
  const users = await env.db.user.findMany({
    where: {
      inGuild: true,
      isBot: false,
      firstLoginAt: null,
      ...inRoles(env.cfg),
      OR: [{ joinedGuildAt: { lt: before } }, { joinedGuildAt: null, createdAt: { lt: before } }],
    },
    orderBy: { createdAt: 'asc' },
    take: 200,
    select: { username: true, globalName: true, robPseudo: true },
  });
  if (users.length === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: `${users.length} membre(s) n’ont jamais utilisé le site`,
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: `Membres du serveur sans aucune connexion au site après ${graceDays} jour(s).\n\n${listOf(users.map(name))}`,
    }),
    { listed: users.length },
  );
};

const recruitsFollowup: Builder = async (env) => {
  const days = num(env.cfg.params.evaluationDays, 14);
  const before = new Date(env.now.getTime() - days * MS.DAY);
  const users = await env.db.user.findMany({
    where: {
      inGuild: true,
      roleIds: { has: RECRUIT_ROLE.id },
      OR: [{ joinedGuildAt: { lt: before } }, { joinedGuildAt: null, createdAt: { lt: before } }],
    },
    select: { discordId: true, username: true, globalName: true, robPseudo: true },
  });
  const done = new Set(
    (await env.db.automationItemMark.findMany({ where: { automationKey: 'recruits_followup' }, select: { itemKey: true } })).map(
      (m) => m.itemKey,
    ),
  );
  const due = users.filter((u) => !done.has(`recruit:${u.discordId}`));
  if (due.length === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: `${due.length} recrue(s) à évaluer`,
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: `Ancienneté d’au moins ${days} jour(s) : ${listOf(due.map(name))}\n\nCe rappel n’est envoyé qu’une fois par recrue. Aucun changement de rôle n’est fait automatiquement : la décision revient à l’état-major.`,
    }),
    { listed: due.length },
    { marks: due.map((u) => `recruit:${u.discordId}`) },
  );
};

const communityApplications: Builder = async (env) => {
  const staleDays = num(env.cfg.params.staleDays, 3);
  const limit = new Date(env.now.getTime() - staleDays * MS.DAY);
  const [waiting, stale] = await Promise.all([
    env.db.application.count({ where: { status: { in: ['NEW', 'HOLD'] } } }),
    env.db.application.count({ where: { status: { in: ['NEW', 'HOLD'] }, createdAt: { lt: limit } } }),
  ]);
  if (waiting === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: `${waiting} candidature(s) à examiner`,
      color: stale > 0 ? AUTOMATION_COLORS.warn : AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: `${stale} d’entre elles attendent depuis plus de ${staleDays} jour(s).\n\nLe détail se consulte dans le centre de recrutement du site, réservé aux responsables.`,
    }),
    { waiting, stale },
  );
};

const communityTickets: Builder = async (env) => {
  const marked = new Set(
    (await env.db.automationItemMark.findMany({ where: { automationKey: 'community_tickets' }, select: { itemKey: true } })).map(
      (m) => m.itemKey,
    ),
  );
  const open = await env.db.ticket.findMany({
    // Les catégories confidentielles ne sont jamais annoncées : l'audience du rapport (`discord.tickets.view`) n'est pas celle de leurs gestionnaires.
    where: { status: { not: 'CLOSED' }, category: { confidential: false } },
    select: {
      number: true,
      priority: true,
      createdAt: true,
      firstResponseAt: true,
      category: { select: { firstResponseMin: true, resolveMin: true } },
    },
    take: 500,
  });
  const flagged = open.filter((t) => {
    const first = t.firstResponseAt === null && env.now.getTime() > t.createdAt.getTime() + t.category.firstResponseMin * 60_000;
    const resolve = env.now.getTime() > t.createdAt.getTime() + t.category.resolveMin * 60_000;
    return (first || resolve || t.priority === 'URGENT') && !marked.has(`ticket:${t.number}`);
  });
  if (flagged.length === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: `${flagged.length} ticket(s) à traiter`,
      color: AUTOMATION_COLORS.alert,
      siteName: env.siteName,
      description: `Tickets en retard ou urgents : ${flagged
        .slice(0, MAX_LIST)
        .map((t) => `n° ${t.number}`)
        .join(', ')}\n\nCe signalement n’est envoyé qu’une fois par ticket. Le contenu reste dans le salon du ticket.`,
    }),
    { flagged: flagged.length },
    { marks: flagged.map((t) => `ticket:${t.number}`) },
  );
};

const communityWelcome: Builder = async (env) => {
  const from = new Date(env.now.getTime() - 7 * MS.DAY);
  const rows = await env.db.communityStatDaily.groupBy({
    by: ['metric'],
    where: { scopeId: 'guild', metric: { in: ['join', 'leave'] }, day: { gte: from } },
    _sum: { value: true },
  });
  const sum = (m: string) => rows.find((r) => r.metric === m)?._sum.value ?? 0;
  const completed = await env.db.onboardingProgress.count({ where: { completedAt: { gte: from } } });
  const joins = sum('join');
  const leaves = sum('leave');
  if (joins + leaves + completed === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: 'Arrivées de la semaine',
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      fields: [
        { name: 'Arrivées', value: String(joins) },
        { name: 'Départs', value: String(leaves) },
        { name: 'Intégrations terminées', value: String(completed) },
      ],
    }),
    { joins, leaves, completed },
  );
};

const communityOnboarding: Builder = async (env) => {
  const cfg = await env.db.welcomeConfig.findUnique({ where: { id: 'welcome' }, select: { enabled: true } });
  if (!cfg?.enabled) return NOTHING;
  const before = new Date(env.now.getTime() - num(env.cfg.params.waitDays, 3) * MS.DAY);
  const done = new Set(
    (await env.db.onboardingProgress.findMany({ where: { completedAt: { not: null } }, select: { discordId: true }, take: 20_000 })).map(
      (r) => r.discordId,
    ),
  );
  const users = (
    await env.db.user.findMany({
      where: { inGuild: true, isBot: false, joinedGuildAt: { lt: before } },
      orderBy: { joinedGuildAt: 'desc' },
      take: 400,
      select: { discordId: true, username: true, globalName: true, robPseudo: true },
    })
  ).filter((u) => !done.has(u.discordId));
  if (users.length === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: `${users.length} membre(s) n’ont pas terminé l’intégration`,
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: listOf(users.map(name)),
    }),
    { listed: users.length },
  );
};

const inactivity: Builder = async (env) => {
  const days = num(env.cfg.params.inactiveDays, 30);
  const before = new Date(env.now.getTime() - days * MS.DAY);
  const users = await env.db.user.findMany({
    where: { inGuild: true, lastLoginAt: { lt: before }, ...inRoles(env.cfg) },
    orderBy: { lastLoginAt: 'asc' },
    take: 200,
    select: { username: true, globalName: true, robPseudo: true },
  });
  if (users.length === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: `${users.length} membre(s) sans connexion au site depuis ${days} jours`,
      color: AUTOMATION_COLORS.warn,
      siteName: env.siteName,
      description: `Constat limité à NOTRE plateforme : cela ne dit rien de l’activité en jeu.\n\n${listOf(users.map(name))}`,
    }),
    { listed: users.length },
  );
};

const staffReport: Builder = async (env) => {
  const inactiveDays = num(env.cfg.params.inactiveDays, 30);
  const before = new Date(env.now.getTime() - inactiveDays * MS.DAY);
  const week = new Date(env.now.getTime() - 7 * MS.DAY);
  const [members, recruits, never, inactive, events] = await Promise.all([
    env.db.user.count({ where: { inGuild: true } }),
    env.db.user.count({ where: { inGuild: true, roleIds: { has: RECRUIT_ROLE.id } } }),
    env.db.user.count({
      where: {
        inGuild: true,
        isBot: false,
        firstLoginAt: null,
        OR: [{ joinedGuildAt: { lt: week } }, { joinedGuildAt: null, createdAt: { lt: week } }],
      },
    }),
    env.db.user.count({ where: { inGuild: true, lastLoginAt: { lt: before } } }),
    env.db.clanEvent.count({
      where: {
        status: 'OPEN',
        NOT: { plan: { is: { lifecycle: 'DRAFT' } } },
        startsAt: { gte: env.now, lt: new Date(env.now.getTime() + 7 * MS.DAY) },
      },
    }),
  ]);
  return send(
    buildEmbedMessage({
      title: 'Rapport hebdomadaire de l’état-major',
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: 'Chiffres tirés du site et du serveur Discord. L’activité en jeu n’est pas connue de la plateforme.',
      fields: [
        { name: 'Effectif', value: String(members), inline: true },
        { name: 'Recrues', value: String(recruits), inline: true },
        { name: 'Jamais connectés au site', value: String(never), inline: true },
        { name: `Sans connexion depuis ${inactiveDays} j`, value: String(inactive), inline: true },
        { name: 'Opérations des 7 prochains jours', value: String(events), inline: true },
      ],
    }),
    { members, recruits, never, inactive, events },
  );
};

// ------------------------------------------------------------------------------------------------------------ opérations

const eventsDigest: Builder = async (env) => {
  const days = num(env.cfg.params.days, 7);
  const rows = await env.db.clanEvent.findMany({
    where: {
      status: 'OPEN',
      NOT: { plan: { is: { lifecycle: 'DRAFT' } } },
      startsAt: { gte: env.now, lt: new Date(env.now.getTime() + days * MS.DAY) },
    },
    orderBy: { startsAt: 'asc' },
    take: 25,
    select: {
      title: true,
      startsAt: true,
      capacity: true,
      roles: { select: { roleId: true } },
      participations: { select: { response: true } },
    },
  });
  // Les opérations RÉSERVÉES à certains rôles ne sont jamais listées ici : le salon n'est protégé que par le droit de voir les opérations.
  const open = rows.filter((e) => e.roles.length === 0);
  const hidden = rows.length - open.length;
  if (rows.length === 0) return NOTHING;
  const lines = open.map((e) => {
    const present = e.participations.filter((p) => p.response === 'PRESENT').length;
    return `• ${formatParis(e.startsAt)} — ${safe(e.title, 80)} (${present}${e.capacity ? ` sur ${e.capacity}` : ''} présent(s))`;
  });
  if (hidden > 0) lines.push(`… et ${hidden} opération(s) réservée(s) à certains rôles, visibles sur le site.`);
  return send(
    buildEmbedMessage({
      title: `Opérations des ${days} prochains jours`,
      color: AUTOMATION_COLORS.info,
      siteName: env.siteName,
      description: lines.join('\n'),
    }),
    { events: rows.length },
  );
};

const eventsSignupReminder: Builder = async (env) => {
  const hours = num(env.cfg.params.hoursBefore, 24);
  const events = await env.db.clanEvent.findMany({
    where: {
      status: 'OPEN',
      NOT: { plan: { is: { lifecycle: 'DRAFT' } } },
      startsAt: { gt: env.now, lte: new Date(env.now.getTime() + hours * 3_600_000) },
    },
    orderBy: { startsAt: 'asc' },
    take: 10,
    select: {
      id: true,
      title: true,
      startsAt: true,
      roles: { select: { roleId: true } },
      participations: { select: { memberDiscordId: true } },
    },
  });
  const done = new Set(
    (await env.db.automationItemMark.findMany({ where: { automationKey: 'events_signup_reminder' }, select: { itemKey: true } })).map(
      (m) => m.itemKey,
    ),
  );
  const mention = new Set<string>();
  const marks: string[] = [];
  const lines: string[] = [];
  for (const e of events) {
    const itemKey = `evsignup:${e.id}`;
    if (done.has(itemKey)) continue;
    const audience = e.roles.length ? env.cfg.roleIds.filter((r) => e.roles.some((x) => x.roleId === r)) : env.cfg.roleIds;
    if (audience.length === 0) continue;
    const answered = new Set(e.participations.map((p) => p.memberDiscordId));
    const users = await env.db.user.findMany({ where: { inGuild: true, roleIds: { hasSome: audience } }, select: { discordId: true } });
    const missing = users.filter((u) => !answered.has(u.discordId) && !mention.has(u.discordId));
    // Au plus 25 mentions par message : les membres au-delà ne sont pas rappelés (l'opération est marquée, jamais répétée à l'infini).
    missing.slice(0, Math.max(0, 25 - mention.size)).forEach((u) => mention.add(u.discordId));
    if (mention.size >= 25 && missing.length === 0) continue;
    marks.push(itemKey);
    lines.push(`• « ${safe(e.title, 80)} » — ${formatParis(e.startsAt)}`);
  }
  if (mention.size === 0) {
    // Rien à rappeler : on marque quand même les opérations déjà complètes pour ne plus les réévaluer.
    return NOTHING;
  }
  return send(
    buildEmbedMessage({
      title: 'Rappel : répondez à l’opération',
      color: AUTOMATION_COLORS.warn,
      siteName: env.siteName,
      description: `${lines.join('\n')}\n\nRépondez sur le site ou dans le salon de l’opération.`,
      mentionUserIds: [...mention],
    }),
    { reminded: mention.size },
    { marks },
  );
};

const eventsLowParticipation: Builder = async (env) => {
  const hours = num(env.cfg.params.hoursBefore, 12);
  const min = num(env.cfg.params.minPresent, 3);
  const events = await env.db.clanEvent.findMany({
    where: {
      status: 'OPEN',
      NOT: { plan: { is: { lifecycle: 'DRAFT' } } },
      startsAt: { gt: env.now, lte: new Date(env.now.getTime() + hours * 3_600_000) },
    },
    orderBy: { startsAt: 'asc' },
    take: 25,
    select: { id: true, title: true, startsAt: true, participations: { select: { response: true } } },
  });
  const done = new Set(
    (await env.db.automationItemMark.findMany({ where: { automationKey: 'events_low_participation' }, select: { itemKey: true } })).map(
      (m) => m.itemKey,
    ),
  );
  const low = events
    .map((e) => ({ e, present: e.participations.filter((p) => p.response === 'PRESENT').length }))
    .filter(({ e, present }) => present < min && !done.has(`evlow:${e.id}`));
  if (low.length === 0) return NOTHING;
  return send(
    buildEmbedMessage({
      title: 'Opération proche avec peu de participants',
      color: AUTOMATION_COLORS.warn,
      siteName: env.siteName,
      description: low
        .map(
          ({ e, present }) =>
            `• « ${safe(e.title, 80)} » — ${formatParis(e.startsAt)} : ${present} présent(s) annoncé(s), minimum souhaité ${min}`,
        )
        .join('\n'),
    }),
    { events: low.length },
    { marks: low.map(({ e }) => `evlow:${e.id}`) },
  );
};

const eventsAttendanceSummary: Builder = async (env) => {
  const events = await env.db.clanEvent.findMany({
    where: {
      status: 'OPEN',
      endsAt: { lt: env.now, gt: new Date(env.now.getTime() - 14 * MS.DAY) },
      participations: { some: { attendance: { not: null } } },
    },
    orderBy: { endsAt: 'desc' },
    take: 25,
    select: { id: true, title: true, endsAt: true, participations: { select: { response: true, attendance: true } } },
  });
  const done = new Set(
    (await env.db.automationItemMark.findMany({ where: { automationKey: 'events_attendance_summary' }, select: { itemKey: true } })).map(
      (m) => m.itemKey,
    ),
  );
  const ready = events.filter(
    (e) => !done.has(`evatt:${e.id}`) && !e.participations.some((p) => p.response === 'PRESENT' && p.attendance === null),
  );
  if (ready.length === 0) return NOTHING;
  const lines = ready.map((e) => {
    const attended = e.participations.filter((p) => p.attendance === 'ATTENDED').length;
    const noShow = e.participations.filter((p) => p.attendance === 'NO_SHOW').length;
    return `• « ${safe(e.title, 80)} » : ${attended} présent(s), ${noShow} absent(s) sans prévenir`;
  });
  return send(
    buildEmbedMessage({
      title: 'Bilan des participations',
      color: AUTOMATION_COLORS.good,
      siteName: env.siteName,
      description: lines.join('\n'),
    }),
    { events: ready.length },
    { marks: ready.map((e) => `evatt:${e.id}`) },
  );
};

// ------------------------------------------------------------------------------------------------------------ technique

/** Types d'incidents annoncés par chaque automatisation technique. */
export const INCIDENT_KINDS: Record<string, string[]> = {
  tech_bot: ['bot_gateway', 'bot_gap'],
  game_providers: ['intel_metaforge', 'intel_steam'],
  tech_sync: ['sync_failure'],
  tech_finance_failures: ['finance_notification_failed'],
};

/** Ce que l'administrateur peut faire face à chaque incident : un message d'alerte sans issue ne sert à rien. */
const INCIDENT_FIXES: Record<string, string> = {
  bot_gateway: 'vérifiez que le bot tourne (page Administration, état du bot) ; il se reconnecte seul dès que Discord répond.',
  bot_gap: 'vérifiez l’hébergement du bot ; aucune donnée n’est perdue, la synchronisation reprend au redémarrage.',
  sync_failure: 'contrôlez les droits du bot sur le serveur (Gérer les rôles, voir les membres) puis relancez la synchronisation.',
  finance_notification_failed:
    'vérifiez le salon choisi dans Configuration → Notifications financières et les droits du bot dessus ; les opérations restent enregistrées.',
  intel_metaforge:
    'rien à faire côté clan : les fiches se mettent à jour dès que MetaForge répond. Vérifiez en jeu les données importantes.',
  intel_steam: 'rien à faire côté clan : les chiffres se mettent à jour dès que Steam répond.',
};

export const INCIDENT_LABELS: Record<string, string> = {
  bot_gateway: 'Connexion du bot à Discord coupée',
  bot_gap: 'Bot interrompu puis redémarré',
  sync_failure: 'Synchronisation Discord en échec',
  finance_notification_failed: 'Notifications financières non publiées',
  intel_metaforge: 'MetaForge indisponible : serveurs et fiches du jeu périmés',
  intel_steam: 'Steam indisponible : joueurs et actualités périmés',
  automation_failed: 'Automatisation en échec',
};

function technical(automationKey: string): Builder {
  return async (env) => {
    const kinds = INCIDENT_KINDS[automationKey] ?? [];
    const incidents = await env.db.technicalIncident.findMany({
      where: { kind: { in: kinds }, announcedAt: null },
      orderBy: { openedAt: 'asc' },
      take: 10,
    });
    if (incidents.length === 0) return NOTHING;
    return send(
      buildEmbedMessage({
        title: incidents.length > 1 ? `${incidents.length} incidents techniques` : 'Incident technique',
        color: AUTOMATION_COLORS.alert,
        siteName: env.siteName,
        description: incidents
          .map(
            (i) =>
              `• **${INCIDENT_LABELS[i.kind] ?? 'Incident'}** — depuis ${formatParis(i.openedAt)}${i.status === 'RESOLVED' ? ' (rétabli)' : ''}${i.detail ? `\n  ${safe(i.detail, 160)}` : ''}${i.status !== 'RESOLVED' && INCIDENT_FIXES[i.kind] ? `\n  **Que faire :** ${INCIDENT_FIXES[i.kind]}` : ''}`,
          )
          .join('\n'),
      }),
      { incidents: incidents.length },
      { incidentIds: incidents.map((i) => i.id) },
    );
  };
}

export const BUILDERS: Record<string, Builder> = {
  finance_daily: financeDaily,
  finance_weekly: financeWeekly,
  treasury_trend: treasuryTrend,
  top_contributors: topContributors,
  goals_report: goalsReport,
  goals_reminders: goalsReminders,
  finance_alerts: financeAlerts,
  members_never_logged: neverLogged,
  recruits_followup: recruitsFollowup,
  members_inactivity: inactivity,
  community_applications: communityApplications,
  community_tickets: communityTickets,
  community_welcome: communityWelcome,
  community_onboarding: communityOnboarding,
  staff_report: staffReport,
  events_digest: eventsDigest,
  events_signup_reminder: eventsSignupReminder,
  events_low_participation: eventsLowParticipation,
  events_attendance_summary: eventsAttendanceSummary,
  ...GAME_BUILDERS,
  ...EXTRA_BUILDERS,
  game_providers: technical('game_providers'),
  tech_bot: technical('tech_bot'),
  tech_sync: technical('tech_sync'),
  tech_finance_failures: technical('tech_finance_failures'),
};
