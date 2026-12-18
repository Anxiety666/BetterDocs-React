import type { Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import type { PermissionKey } from '../permissions';
import { createEventInTx, visibleFilter, type EventActor } from '../events/service';
import { toParisLocal } from '../events/time';
import { buildIcs, detectConflicts, recurrenceDates, type IcsEvent, type Recurrence } from './calendar';
import { getPlanView, type PlanViewer } from './plan';
import { KIND_LABEL, LIFECYCLE_LABEL, isOperationKind, type Lifecycle, type ReadinessState } from './templates';

const vis = (v: PlanViewer): Prisma.ClanEventWhereInput => visibleFilter(v.roleIds, v.permissions.has('events.update'));

// ============================================================================================================ calendrier
export interface CalendarItem {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  cancelled: boolean;
  kind: string;
  kindLabel: string;
  lifecycle: Lifecycle | null;
  lifecycleLabel: string | null;
  difficulty: string | null;
  capacity: number | null;
  present: number;
  myResponse: string | null;
  isWipe: boolean;
  /** Opérations auxquelles le lecteur est inscrit (présent/peut-être) qui se chevauchent avec celle-ci. */
  myConflicts: string[];
  /** Gestionnaires : toute autre opération ouverte qui chevauche. */
  overlaps: string[];
}

/** Opérations visibles du lecteur sur une plage (jamais une opération ciblée par rôles qu'il ne peut pas voir). */
export async function calendarItems(prisma: PrismaClient, v: PlanViewer, from: Date, to: Date): Promise<CalendarItem[]> {
  if (!v.permissions.has('events.view')) return [];
  const rows = await prisma.clanEvent.findMany({
    where: { AND: [vis(v), { startsAt: { lt: to } }, { endsAt: { gt: from } }] },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    take: 500,
    include: {
      plan: { select: { kind: true, lifecycle: true, difficulty: true } },
      wipe: { select: { status: true } },
      participations: { select: { memberDiscordId: true, response: true } },
    },
  });
  const manager = v.permissions.has('events.update');
  const open = rows.filter((r) => r.status === 'OPEN');
  const mine = new Set(
    open.filter((r) => r.participations.some((p) => p.memberDiscordId === v.discordId && p.response !== 'ABSENT')).map((r) => r.id),
  );
  const pairs = detectConflicts(open.map((r) => ({ id: r.id, startsAt: r.startsAt, endsAt: r.endsAt })));
  return rows.map((r) => {
    const my = r.participations.find((p) => p.memberDiscordId === v.discordId)?.response ?? null;
    const others = pairs.flatMap((p) => (p.a === r.id ? [p.b] : p.b === r.id ? [p.a] : []));
    const kind = r.plan?.kind ?? (r.wipe ? 'wipe_prep' : 'other');
    return {
      id: r.id,
      title: r.title,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      cancelled: r.status === 'CANCELLED',
      kind,
      kindLabel: isOperationKind(kind) ? KIND_LABEL[kind] : KIND_LABEL.other,
      lifecycle: r.plan?.lifecycle ?? null,
      lifecycleLabel: r.plan ? LIFECYCLE_LABEL[r.plan.lifecycle] : null,
      difficulty: r.plan?.difficulty ?? null,
      capacity: r.capacity,
      present: r.participations.filter((p) => p.response === 'PRESENT').length,
      myResponse: my,
      isWipe: Boolean(r.wipe),
      myConflicts: mine.has(r.id) ? others.filter((o) => mine.has(o)) : [],
      overlaps: manager ? others : [],
    };
  });
}

/** Chevauchements avec une plage proposée (formulaire de planification) : seulement des opérations visibles du lecteur. */
export async function slotConflicts(prisma: PrismaClient, v: PlanViewer, startsAt: Date, endsAt: Date, excludeId?: string) {
  if (!v.permissions.has('events.view')) return [];
  const rows = await prisma.clanEvent.findMany({
    where: {
      AND: [
        vis(v),
        { status: 'OPEN', startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
        ...(excludeId ? [{ id: { not: excludeId } }] : []),
      ],
    },
    select: { id: true, title: true, startsAt: true, endsAt: true },
    take: 10,
  });
  return rows;
}

/** Fichier ICS des opérations OUVERTES visibles du lecteur, de `from` à `to` (aucun service externe). */
export async function exportIcs(prisma: PrismaClient, v: PlanViewer, from: Date, to: Date, now: Date, siteUrl?: string): Promise<string> {
  const items = (await calendarItems(prisma, v, from, to)).filter((i) => !i.cancelled);
  const events: IcsEvent[] = items.map((i) => ({
    id: i.id,
    title: i.title,
    description: i.kindLabel,
    startsAt: i.startsAt,
    endsAt: i.endsAt,
    url: siteUrl ? `${siteUrl.replace(/\/$/, '')}/commandement/operations/${i.id}` : null,
  }));
  return buildIcs(events, now);
}

// ============================================================================================================ série récurrente
class SeriesForbidden extends Error {}

export type SeriesResult =
  | { ok: true; created: { id: string; startsAt: Date }[]; skipped: { index: number; reason: string }[] }
  | { ok: false; code: 'not_found' | 'forbidden' | 'invalid' | 'too_many'; message?: string };

/**
 * Récurrence = de VRAIES opérations indépendantes (chacune s'inscrit, s'annule, se publie seule), reliées par `recurrenceGroupId`.
 * Même heure LOCALE de Paris à travers les changements d'heure ; une heure inexistante est signalée, jamais décalée en silence.
 * Aucune publication Discord automatique (aucun spam) : l'organisateur publie chaque occurrence s'il le souhaite.
 */
export async function createSeries(
  prisma: PrismaClient,
  actor: EventActor,
  perms: ReadonlySet<PermissionKey>,
  sourceId: string,
  rule: Recurrence,
  count: number,
  now: Date,
  guildId: string | null,
): Promise<SeriesResult> {
  if (!perms.has('events.create') || !perms.has('events.update')) return { ok: false, code: 'forbidden' };
  const settings = await prisma.commandSettings.findUnique({ where: { id: 'command' } });
  const max = settings?.recurrenceMaxCount ?? 12;
  if (!Number.isInteger(count) || count < 1) return { ok: false, code: 'invalid' };
  if (count > max) return { ok: false, code: 'too_many', message: `Au plus ${max} occurrences.` };
  const src = await prisma.clanEvent.findUnique({
    where: { id: sourceId },
    include: {
      roles: true,
      plan: { include: { objectives: true, checklist: true, loadout: true, squads: true } },
    },
  });
  if (!src?.plan || src.status === 'CANCELLED') return { ok: false, code: 'not_found' };
  const plan = src.plan;
  if (plan.lifecycle === 'DRAFT')
    return { ok: false, code: 'invalid', message: 'Un brouillon ne peut pas servir de modèle de série : ouvrez-le d’abord.' };
  const { dates, skipped } = recurrenceDates(src.startsAt, rule, count);
  const group = plan.recurrenceGroupId ?? src.id;
  const created: { id: string; startsAt: Date }[] = [];
  // Tout ou rien : une série n'est jamais à moitié créée. Chaque occurrence porte une clé déterministe (groupe + instant) :
  // un double clic ou un renvoi ne crée aucune occurrence en double (elles sont signalées « déjà créées »).
  const outcome = await prisma
    .$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'command:series:' + group}, 0))`;
      for (const startsAt of dates) {
        if (startsAt <= now) {
          skipped.push({ index: created.length + skipped.length + 1, reason: 'Date passée.' });
          continue;
        }
        const creationKey = `series:${group}:${startsAt.toISOString()}`;
        const prior = await tx.operationPlan.findUnique({ where: { creationKey }, select: { eventId: true } });
        if (prior) {
          skipped.push({ index: created.length + skipped.length + 1, reason: 'Déjà créée.' });
          continue;
        }
        const id = await createEventInTx(
          tx,
          actor,
          {
            title: src.title,
            description: src.description,
            objective: src.objective,
            startsAt,
            durationMinutes: src.durationMinutes,
            capacity: src.capacity,
            roleIds: src.roles.map((x) => x.roleId),
            reminderOffsets: [...new Set([60, 15])],
          },
          now,
          { perms, guildId, discordChannelId: null },
        );
        if (id === 'forbidden' || id === 'unknown') throw new SeriesForbidden();
        await tx.operationPlan.create({
          data: {
            eventId: id,
            kind: plan.kind,
            templateKey: plan.templateKey,
            difficulty: plan.difficulty,
            lifecycle: 'PLANNED',
            prerequisites: plan.prerequisites,
            briefing: plan.briefing,
            budgetEstimate: plan.budgetEstimate,
            minParticipants: plan.minParticipants,
            leaderDiscordId: plan.leaderDiscordId,
            recurrenceGroupId: group,
            creationKey,
            updatedBy: actor.discordId,
          },
        });
        for (const o of plan.objectives)
          await tx.operationObjective.create({ data: { eventId: id, label: o.label, isMain: o.isMain, position: o.position } });
        for (const c of plan.checklist)
          await tx.operationChecklistItem.create({ data: { eventId: id, scope: c.scope, label: c.label, position: c.position } });
        for (const l of plan.loadout)
          await tx.operationLoadoutItem.create({
            data: {
              eventId: id,
              assetId: l.assetId,
              label: l.label,
              quantity: l.quantity,
              perMember: l.perMember,
              alternative: l.alternative,
              squadId: l.squadId,
              position: l.position,
            },
          });
        for (const s of plan.squads) await tx.operationSquad.create({ data: { eventId: id, squadId: s.squadId } });
        created.push({ id, startsAt });
      }
      if (!plan.recurrenceGroupId) await tx.operationPlan.update({ where: { eventId: src.id }, data: { recurrenceGroupId: group } });
      return 'ok' as const;
    })
    .catch((e: unknown) => {
      if (e instanceof SeriesForbidden) return 'forbidden' as const;
      throw e;
    });
  if (outcome === 'forbidden') return { ok: false, code: 'forbidden' };
  await writeAudit(prisma, {
    category: 'SYSTEM',
    action: 'operation.series_created',
    actorDiscordId: actor.discordId,
    actorName: actor.username,
    targetType: 'event',
    targetId: src.id,
    details: { rule, created: created.length, skipped: skipped.length },
    ip: actor.ip ?? null,
  });
  return { ok: true, created, skipped };
}

// ============================================================================================================ centre de commandement
export interface OperationCard {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  kind: string;
  kindLabel: string;
  lifecycle: Lifecycle | null;
  lifecycleLabel: string | null;
  difficulty: string | null;
  capacity: number | null;
  present: number;
  myResponse: string | null;
  readiness: { score: number | null; state: ReadinessState } | null;
  inProgress: boolean;
}
export interface Decision {
  code: 'no_leader' | 'low_readiness' | 'under_staffed' | 'mission_blocked' | 'mission_overdue' | 'no_debrief';
  label: string;
  eventId?: string;
  missionId?: string;
}
export interface CommandOverview {
  now: Date;
  operations: OperationCard[];
  myMissions: { id: string; title: string; status: string; priority: string; dueAt: Date | null; overdue: boolean }[];
  myDeclared: { weekly: number; hasPreference: boolean };
  mySquads: { id: string; name: string }[];
  nextWipe: { eventId: string; startsAt: Date; serverName: string | null; present: number } | null;
  decisions: Decision[];
  /** Gestionnaires : nombre de membres ayant déclaré des créneaux (agrégat). */
  declaredMembers: number | null;
  counts: { open: number; missionsOpen: number };
}

/** Données du COMMAND CENTER, adaptées aux droits : les décisions et agrégats ne sont calculés que pour `events.update`. */
export async function commandOverview(prisma: PrismaClient, v: PlanViewer, now: Date): Promise<CommandOverview> {
  const manager = v.permissions.has('events.update');
  const horizon = new Date(now.getTime() + 21 * 86_400_000);
  const items = (await calendarItems(prisma, v, new Date(now.getTime() - 6 * 3_600_000), horizon)).filter(
    (i) => !i.cancelled && i.endsAt > now,
  );
  const top = items.slice(0, 6);
  const cards: OperationCard[] = [];
  for (const i of top) {
    const view = i.lifecycle ? await getPlanView(prisma, v, i.id) : null;
    cards.push({
      id: i.id,
      title: i.title,
      startsAt: i.startsAt,
      endsAt: i.endsAt,
      kind: i.kind,
      kindLabel: i.kindLabel,
      lifecycle: i.lifecycle,
      lifecycleLabel: i.lifecycleLabel,
      difficulty: i.difficulty,
      capacity: i.capacity,
      present: i.present,
      myResponse: i.myResponse,
      readiness: view ? view.readiness : null,
      inProgress: i.startsAt <= now,
    });
  }
  const [missions, avail, pref, squads, wipe] = await Promise.all([
    v.permissions.has('events.view')
      ? prisma.mission.findMany({ where: { assigneeUserId: v.userId, status: { not: 'DONE' } }, orderBy: [{ dueAt: 'asc' }], take: 5 })
      : Promise.resolve([]),
    prisma.memberAvailability.count({ where: { userId: v.userId, kind: 'WEEKLY' } }),
    prisma.memberPreference.findUnique({ where: { userId: v.userId }, select: { userId: true } }),
    prisma.squadMember.findMany({
      where: { userId: v.userId, squad: { active: true } },
      select: { squad: { select: { id: true, name: true } } },
    }),
    v.permissions.has('events.view')
      ? prisma.wipeDeparture.findFirst({
          where: { status: 'SCHEDULED', event: { AND: [vis(v), { status: 'OPEN', startsAt: { gt: now } }] } },
          orderBy: { event: { startsAt: 'asc' } },
          include: { event: { select: { id: true, startsAt: true, participations: { select: { response: true } } } } },
        })
      : Promise.resolve(null),
  ]);
  const decisions: Decision[] = [];
  let declaredMembers: number | null = null;
  let blockedOrLate = 0;
  if (manager) {
    const soon = new Date(now.getTime() + 72 * 3_600_000);
    for (const c of cards) {
      if (c.startsAt > soon || !c.lifecycle || c.lifecycle === 'DONE') continue;
      const plan = await prisma.operationPlan.findUnique({
        where: { eventId: c.id },
        select: { leaderDiscordId: true, minParticipants: true },
      });
      if (plan && !plan.leaderDiscordId)
        decisions.push({ code: 'no_leader', eventId: c.id, label: `« ${c.title} » n’a pas de responsable désigné.` });
      if (plan?.minParticipants && c.present < plan.minParticipants)
        decisions.push({
          code: 'under_staffed',
          eventId: c.id,
          label: `« ${c.title} » : ${c.present} inscrit(s) pour ${plan.minParticipants} minimum.`,
        });
      if (c.readiness?.state === 'low')
        decisions.push({ code: 'low_readiness', eventId: c.id, label: `« ${c.title} » est encore peu préparée.` });
    }
    const late = await prisma.mission.findMany({
      where: { OR: [{ status: 'BLOCKED' }, { status: { not: 'DONE' }, dueAt: { lt: now } }] },
      orderBy: { dueAt: 'asc' },
      take: 6,
    });
    blockedOrLate = late.length;
    for (const m of late)
      decisions.push(
        m.status === 'BLOCKED'
          ? { code: 'mission_blocked', missionId: m.id, label: `Mission bloquée : « ${m.title} ».` }
          : { code: 'mission_overdue', missionId: m.id, label: `Mission en retard : « ${m.title} ».` },
      );
    const ended = await prisma.clanEvent.findMany({
      where: {
        status: 'OPEN',
        endsAt: { lt: now, gt: new Date(now.getTime() - 7 * 86_400_000) },
        plan: { is: { lifecycle: { in: ['READY', 'IN_PROGRESS', 'DONE'] }, debrief: { is: null } } },
      },
      select: { id: true, title: true },
      take: 5,
    });
    for (const e of ended) decisions.push({ code: 'no_debrief', eventId: e.id, label: `« ${e.title} » attend son débriefing.` });
    declaredMembers = (
      await prisma.memberAvailability.findMany({
        where: { kind: 'WEEKLY', user: { inGuild: true } },
        distinct: ['userId'],
        select: { userId: true },
      })
    ).length;
  }
  return {
    now,
    operations: cards,
    myMissions: missions.map((m) => ({
      id: m.id,
      title: m.title,
      status: m.status,
      priority: m.priority,
      dueAt: m.dueAt,
      overdue: m.dueAt !== null && m.dueAt < now,
    })),
    myDeclared: { weekly: avail, hasPreference: Boolean(pref) },
    mySquads: squads.map((s) => s.squad),
    nextWipe: wipe
      ? {
          eventId: wipe.eventId,
          startsAt: wipe.event.startsAt,
          serverName: wipe.serverName,
          present: wipe.event.participations.filter((p) => p.response === 'PRESENT').length,
        }
      : null,
    decisions: decisions.slice(0, 12),
    declaredMembers,
    counts: { open: items.length, missionsOpen: missions.length + blockedOrLate },
  };
}

// ============================================================================================================ préparation du Wipe
export interface WipePrep {
  eventId: string;
  startsAt: Date;
  startsAtLocal: string;
  serverName: string | null;
  regionLabel: string;
  message: string;
  counts: { present: number; maybe: number; absent: number };
  plan: Awaited<ReturnType<typeof getPlanView>>;
  history: { eventId: string; startsAt: Date; serverName: string | null; status: string; attended: number; registered: number }[];
}
/**
 * Centre de préparation du Wipe : réutilise le départ collectif (`WipeDeparture`) et le plan d'opération ; ne déclenche AUCUN Wipe,
 * aucune remise à zéro financière ni saisonnière. Absence de départ planifié = `null` (jamais d'heure inventée).
 */
export async function wipePrep(
  prisma: PrismaClient,
  v: PlanViewer,
  now: Date,
): Promise<{ next: WipePrep | null; history: WipePrep['history'] }> {
  if (!v.permissions.has('events.view')) return { next: null, history: [] };
  const rows = await prisma.wipeDeparture.findMany({
    where: { event: vis(v) },
    orderBy: { event: { startsAt: 'desc' } },
    take: 8,
    include: {
      event: { select: { id: true, startsAt: true, status: true, participations: { select: { response: true, attendance: true } } } },
    },
  });
  const history = rows
    .filter((r) => r.event.startsAt <= now || r.status !== 'SCHEDULED')
    .slice(0, 5)
    .map((r) => ({
      eventId: r.eventId,
      startsAt: r.event.startsAt,
      serverName: r.serverName,
      status: r.event.status === 'CANCELLED' ? 'CANCELLED' : r.status,
      attended: r.event.participations.filter((p) => p.attendance === 'ATTENDED').length,
      registered: r.event.participations.filter((p) => p.response === 'PRESENT').length,
    }));
  const n = rows
    .filter((r) => r.status === 'SCHEDULED' && r.event.status === 'OPEN' && r.event.startsAt > now)
    .sort((a, b) => a.event.startsAt.getTime() - b.event.startsAt.getTime())[0];
  if (!n) return { next: null, history };
  const regionLabel = n.region === 'EU' ? 'Europe' : n.region;
  return {
    next: {
      eventId: n.eventId,
      startsAt: n.event.startsAt,
      startsAtLocal: toParisLocal(n.event.startsAt),
      serverName: n.serverName,
      regionLabel,
      message: n.message,
      counts: {
        present: n.event.participations.filter((p) => p.response === 'PRESENT').length,
        maybe: n.event.participations.filter((p) => p.response === 'MAYBE').length,
        absent: n.event.participations.filter((p) => p.response === 'ABSENT').length,
      },
      plan: await getPlanView(prisma, v, n.eventId),
      history,
    },
    history,
  };
}
