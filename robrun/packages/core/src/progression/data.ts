import type { Db } from '@robrun/db';
import { METRICS, emptyFacts, isoWeekOf, type Facts, type MetricKey } from './catalog';
import { levelOf } from './curve';

/**
 * Lecture SEULE des sources de la plateforme (Académie, opérations, contributions comptées). La progression ne modifie jamais ces tables :
 * elle reste indépendante du moteur financier. Les contributions sont COMPTÉES (jamais leur montant).
 */
export interface RawEvent {
  id: string;
  startsAt: Date;
  isDeparture: boolean;
  /** Présences réellement marquées sur cette opération (toutes personnes confondues). */
  attendedCount: number;
}
export interface RawUserData {
  userId: string;
  discordId: string;
  firstLoginAt: Date | null;
  tenureFrom: Date;
  progress: { slug: string; trackId: string | null; completedAt: Date; pass: boolean; perfect: boolean }[];
  trackSlugs: Map<string, Set<string>>;
  proposals: { id: string; at: Date }[];
  events: RawEvent[];
  contributions: { id: string; at: Date }[];
}

const PASS_RATIO = 0.7;

export async function loadUserData(db: Db, userId: string, now: Date, opts: { noAcademy?: boolean } = {}): Promise<RawUserData | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, discordId: true, firstLoginAt: true, joinedGuildAt: true, createdAt: true },
  });
  if (!user) return null;
  const [progress, modules, proposals, parts, contributions] = await Promise.all([
    opts.noAcademy ? Promise.resolve([]) : db.academyProgress.findMany({ where: { userId } }),
    opts.noAcademy
      ? Promise.resolve([])
      : db.academyModule.findMany({ where: { status: 'PUBLISHED' }, select: { slug: true, trackId: true } }),
    opts.noAcademy
      ? Promise.resolve([])
      : db.academyContribution.findMany({
          where: { authorId: userId, status: 'ACCEPTED', reviewedAt: { not: null } },
          select: { id: true, reviewedAt: true },
        }),
    db.clanEventParticipation.findMany({
      where: { memberDiscordId: user.discordId, attendance: 'ATTENDED', event: { status: 'OPEN', endsAt: { lte: now } } },
      select: { eventId: true, event: { select: { startsAt: true, wipe: { select: { status: true } } } } },
    }),
    db.contribution.findMany({
      where: { memberDiscordId: user.discordId, kind: 'CONTRIBUTION', status: 'ACTIVE' },
      select: { id: true, contributedAt: true },
    }),
  ]);
  const trackOf = new Map(modules.map((m) => [m.slug, m.trackId]));
  const trackSlugs = new Map<string, Set<string>>();
  for (const m of modules) {
    if (!trackSlugs.has(m.trackId)) trackSlugs.set(m.trackId, new Set());
    trackSlugs.get(m.trackId)!.add(m.slug);
  }
  const eventIds = parts.map((p) => p.eventId);
  const counts = eventIds.length
    ? await db.clanEventParticipation.groupBy({
        by: ['eventId'],
        where: { eventId: { in: eventIds }, attendance: 'ATTENDED' },
        _count: { _all: true },
      })
    : [];
  const countOf = new Map(counts.map((c) => [c.eventId, c._count._all]));
  // Lecture seule (bot) : l'Académie n'est pas lisible par son rôle PostgreSQL → reconstruite depuis le registre d'expérience (écrit par le site).
  const led = opts.noAcademy ? await academyFromLedger(db, userId) : null;
  return {
    userId,
    discordId: user.discordId,
    firstLoginAt: user.firstLoginAt,
    tenureFrom: user.joinedGuildAt ?? user.firstLoginAt ?? user.createdAt,
    progress: led
      ? led.progress
      : progress.map((p) => ({
          slug: p.moduleSlug,
          trackId: trackOf.get(p.moduleSlug) ?? null,
          completedAt: p.completedAt,
          pass: p.bestMax !== null && p.bestScore !== null && p.bestMax > 0 && p.bestScore >= p.bestMax * PASS_RATIO,
          perfect: p.bestMax !== null && p.bestScore !== null && p.bestMax > 0 && p.bestScore === p.bestMax,
        })),
    trackSlugs,
    proposals: led ? led.proposals : proposals.map((p) => ({ id: p.id, at: p.reviewedAt! })),
    events: parts.map((p) => ({
      id: p.eventId,
      startsAt: p.event.startsAt,
      isDeparture: p.event.wipe !== null && p.event.wipe.status !== 'CANCELLED',
      attendedCount: countOf.get(p.eventId) ?? 0,
    })),
    contributions: onePerClanDay(contributions.map((c) => ({ id: c.id, at: c.contributedAt }))),
  };
}

/**
 * Anti-fractionnement : une contribution fractionnée en dix versements le même jour ne vaut pas dix fois plus. Seule la PREMIÈRE contribution
 * de chaque jour du clan (Europe/Paris) compte pour l'expérience, les trophées et les défis ; les suivantes sont ignorées. Aucun montant n'est lu.
 * Si la représentante d'un jour est annulée, la suivante la remplace (le moteur écrit alors l'inverse puis l'attribution : net inchangé).
 */
export function onePerClanDay(list: { id: string; at: Date }[]): { id: string; at: Date }[] {
  const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
  const best = new Map<string, { id: string; at: Date }>();
  for (const c of list) {
    const day = fmt.format(c.at);
    const cur = best.get(day);
    if (!cur || c.at < cur.at || (c.at.getTime() === cur.at.getTime() && c.id < cur.id)) best.set(day, c);
  }
  return [...best.values()].sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
}

async function academyFromLedger(db: Db, userId: string): Promise<Pick<RawUserData, 'progress' | 'proposals'>> {
  const rows = await db.xpEvent.findMany({
    where: { userId, ruleKey: { startsWith: 'academy.' }, kind: { in: ['AWARD', 'REVERSAL'] } },
    select: { id: true, ruleKey: true, sourceRef: true, kind: true, reversesId: true, occurredAt: true },
  });
  const reversed = new Set(rows.filter((r) => r.kind === 'REVERSAL' && r.reversesId).map((r) => r.reversesId));
  const live = rows.filter((r) => r.kind === 'AWARD' && !reversed.has(r.id));
  const mods = new Map<string, { slug: string; trackId: string | null; completedAt: Date; pass: boolean; perfect: boolean }>();
  for (const r of live.filter((x) => x.ruleKey === 'academy.module'))
    mods.set(r.sourceRef, { slug: r.sourceRef, trackId: null, completedAt: r.occurredAt, pass: false, perfect: false });
  for (const r of live) {
    const m = mods.get(r.sourceRef);
    if (!m) continue;
    if (r.ruleKey === 'academy.quiz_pass') m.pass = true;
    if (r.ruleKey === 'academy.quiz_perfect') m.perfect = true;
  }
  return {
    progress: [...mods.values()],
    proposals: live.filter((x) => x.ruleKey === 'academy.proposal').map((r) => ({ id: r.sourceRef, at: r.occurredAt })),
  };
}

export interface Window {
  from: Date | null;
  to: Date | null;
}
const within = (d: Date, w: Window): boolean => (!w.from || d >= w.from) && (!w.to || d < w.to);

/** Parcours terminés dans la fenêtre : tous les modules PUBLIÉS du parcours sont faits (la date = celle du dernier module). */
export function completedTracks(raw: RawUserData, w: Window): { trackId: string; at: Date }[] {
  const done = new Map(raw.progress.map((p) => [p.slug, p.completedAt]));
  const out: { trackId: string; at: Date }[] = [];
  for (const [trackId, slugs] of raw.trackSlugs) {
    if (slugs.size === 0 || ![...slugs].every((s) => done.has(s))) continue;
    const at = new Date(Math.max(...[...slugs].map((s) => done.get(s)!.getTime())));
    if (within(at, w)) out.push({ trackId, at });
  }
  return out;
}

/** Opérations qui comptent : présence marquée ET au moins `minAttendees` présences réelles (sinon aucune expérience : anti-ferme). */
export function validEvents(raw: RawUserData, w: Window, minAttendees: number): RawEvent[] {
  return raw.events.filter((e) => e.attendedCount >= minAttendees && within(e.startsAt, w));
}

/** Mesures du membre dans une fenêtre (les mesures non datées — ancienneté, niveau, régularité — sont fournies par `extra`). */
export function factsFor(raw: RawUserData, w: Window, minAttendees: number, extra: Partial<Facts> = {}): Facts {
  const f = emptyFacts();
  const prog = raw.progress.filter((p) => within(p.completedAt, w));
  f.academy_modules = prog.length;
  f.academy_quiz_pass = prog.filter((p) => p.pass).length;
  f.academy_quiz_perfect = prog.filter((p) => p.perfect).length;
  f.academy_tracks = completedTracks(raw, w).length;
  f.academy_proposals = raw.proposals.filter((p) => within(p.at, w)).length;
  const ev = validEvents(raw, w, minAttendees);
  f.events_attended = ev.length;
  f.departures_attended = ev.filter((e) => e.isDeparture).length;
  const perWeek = new Map<string, number>();
  for (const e of ev) {
    const k = isoWeekOf(e.startsAt).key;
    perWeek.set(k, (perWeek.get(k) ?? 0) + 1);
  }
  f.ops_best_week = Math.max(0, ...perWeek.values());
  f.contributions_validated = raw.contributions.filter((c) => within(c.at, w)).length;
  return { ...f, ...extra };
}

/** Mesures à vie (comptées à partir de `from`) : celles qui alimentent les trophées. */
export function lifetimeFacts(
  raw: RawUserData,
  opts: {
    from: Date | null;
    minAttendees: number;
    now: Date;
    xpTotal: number;
    weeksActive: number;
    challengesCompleted: number;
    goalsHelped: number;
    seasonsPlayed: number;
  },
): Facts {
  const w: Window = { from: opts.from, to: null };
  const allTracks = [...raw.trackSlugs.keys()];
  const tracksDone = completedTracks(raw, w);
  const first = raw.progress.map((p) => p.completedAt.getTime()).sort((a, b) => a - b)[0];
  return factsFor(raw, w, opts.minAttendees, {
    tenure_days: Math.max(0, Math.floor((opts.now.getTime() - raw.tenureFrom.getTime()) / 86_400_000)),
    weeks_active: opts.weeksActive,
    challenges_completed: opts.challengesCompleted,
    goals_helped: opts.goalsHelped,
    seasons_played: opts.seasonsPlayed,
    level: levelOf(opts.xpTotal),
    all_tracks_done: allTracks.length > 0 && tracksDone.length === allTracks.length ? 1 : 0,
    fast_start:
      raw.firstLoginAt &&
      first !== undefined &&
      first <= raw.firstLoginAt.getTime() + 86_400_000 &&
      first >= raw.firstLoginAt.getTime() - 60_000
        ? 1
        : 0,
  });
}

/** Valeur d'une mesure à fenêtre (défis). */
export function metricValue(raw: RawUserData, metric: MetricKey, w: Window, minAttendees: number): number {
  if (!METRICS[metric].windowed) return 0;
  return factsFor(raw, w, minAttendees)[metric];
}
