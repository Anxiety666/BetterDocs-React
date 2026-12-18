import type { PrismaClient } from '@robrun/db';
import { canManageEvent, visibleFilter } from '../events/service';
import type { PlanViewer } from './plan';
import { KIND_LABEL, LIFECYCLE_LABEL, readinessState, type Lifecycle, type ReadinessState } from './templates';

/**
 * « Ma préparation » et synthèse collective.
 * Tout ce qui est « équipement » vient de ce que les membres ont DÉCLARÉ eux-mêmes : ce n'est jamais leur inventaire réel en jeu
 * (auquel nous n'avons pas accès). Aucun montant, aucune donnée financière ni de disponibilité nominative n'est exposé ici.
 */

const OPEN_LIFECYCLES: Lifecycle[] = ['PLANNED', 'REGISTRATION', 'READY', 'IN_PROGRESS'];

export interface MyNeed {
  assetId: string;
  label: string;
  needed: number;
  declared: number;
  missing: number;
  alternative: string | null;
}
export interface PersonalReadiness {
  score: number | null;
  state: ReadinessState;
}

/** Préparation PERSONNELLE : cases « pour moi » cochées + équipement « par membre » couvert par ce que j'ai déclaré. */
export function personalReadiness(
  checklist: readonly { done: boolean }[],
  needs: readonly Pick<MyNeed, 'needed' | 'declared'>[],
): PersonalReadiness {
  const parts: number[] = [];
  if (checklist.length > 0) parts.push(checklist.filter((c) => c.done).length / checklist.length);
  const total = needs.reduce((a, n) => a + n.needed, 0);
  if (total > 0) parts.push(needs.reduce((a, n) => a + Math.min(n.declared, n.needed), 0) / total);
  if (parts.length === 0) return { score: null, state: 'unknown' };
  const score = Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
  return { score, state: readinessState(score) };
}

export interface MyPreparation {
  now: Date;
  next: null | {
    eventId: string;
    title: string;
    startsAt: Date;
    endsAt: Date;
    kind: string;
    kindLabel: string;
    lifecycle: Lifecycle | null;
    lifecycleLabel: string | null;
    difficulty: string | null;
    mainObjective: string | null;
    briefing: string;
    prerequisites: string;
    leaderName: string | null;
    myResponse: string | null;
    mySlot: 'PRIMARY' | 'SUBSTITUTE' | null;
    registered: boolean;
    squads: { id: string; name: string; leaderName: string | null }[];
    needs: MyNeed[];
    personalChecklist: { id: string; label: string; done: boolean }[];
    teamChecklist: { done: number; total: number };
    readiness: PersonalReadiness;
  };
  later: { eventId: string; title: string; startsAt: Date }[];
  missions: { id: string; title: string; status: string; priority: string; dueAt: Date | null; overdue: boolean; eventId: string | null }[];
  gear: { assetId: string; label: string; quantity: number }[];
  availability: { weekly: number; oneOff: number; hasPreference: boolean };
  /** Lien d'orientation : la progression ne dépend jamais de cette page (aucun XP n'est donné pour une préparation). */
  progression: { href: string; note: string };
}

export async function myPreparation(prisma: PrismaClient, v: PlanViewer, now: Date): Promise<MyPreparation | null> {
  if (!v.permissions.has('events.view')) return null;
  const vis = visibleFilter(v.roleIds, v.permissions.has('events.update'));
  const events = await prisma.clanEvent.findMany({
    where: { AND: [vis, { status: 'OPEN', endsAt: { gt: now } }] },
    orderBy: { startsAt: 'asc' },
    take: 25,
    include: { plan: { select: { lifecycle: true } } },
  });
  const open = events.filter((e) => !e.plan || OPEN_LIFECYCLES.includes(e.plan.lifecycle));
  const ids = open.map((e) => e.id);
  const [parts, rosters, gearRows, missionRows, avail, pref] = await Promise.all([
    prisma.clanEventParticipation.findMany({
      where: { eventId: { in: ids }, memberDiscordId: v.discordId },
      select: { eventId: true, response: true },
    }),
    prisma.operationRosterEntry.findMany({ where: { eventId: { in: ids }, userId: v.userId }, select: { eventId: true, slot: true } }),
    prisma.memberGear.findMany({ where: { userId: v.userId }, select: { assetId: true, quantity: true } }),
    prisma.mission.findMany({
      where: { assigneeUserId: v.userId, status: { not: 'DONE' } },
      orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: 20,
      select: { id: true, title: true, status: true, priority: true, dueAt: true, eventId: true },
    }),
    prisma.memberAvailability.groupBy({ by: ['kind'], where: { userId: v.userId }, _count: true }),
    prisma.memberPreference.findUnique({ where: { userId: v.userId }, select: { userId: true } }),
  ]);
  const resp = new Map(parts.map((p) => [p.eventId, p.response]));
  const slot = new Map(rosters.map((r) => [r.eventId, r.slot as 'PRIMARY' | 'SUBSTITUTE']));
  const mine = open.filter((e) => resp.get(e.id) === 'PRESENT' || resp.get(e.id) === 'MAYBE' || slot.has(e.id));
  const pick = mine[0] ?? open[0] ?? null;

  const gearAssets = gearRows.length
    ? await prisma.gameAsset.findMany({
        where: { id: { in: gearRows.map((g) => g.assetId) } },
        select: { id: true, nameFr: true, nameEn: true },
      })
    : [];
  const gearName = new Map(gearAssets.map((a) => [a.id, a.nameFr !== null && a.nameFr.length > 0 ? a.nameFr : a.nameEn]));
  const have = new Map(gearRows.map((g) => [g.assetId, g.quantity]));

  let next: MyPreparation['next'] = null;
  if (pick) {
    const plan = await prisma.operationPlan.findUnique({
      where: { eventId: pick.id },
      include: {
        objectives: { orderBy: { position: 'asc' } },
        checklist: { orderBy: { position: 'asc' }, include: { ticks: { where: { userId: v.userId } } } },
        loadout: { orderBy: { position: 'asc' } },
        squads: { select: { squadId: true } },
      },
    });
    const squadRows = await prisma.squad.findMany({
      where: {
        active: true,
        members: { some: { userId: v.userId } },
        ...(plan ? { OR: [{ operations: { some: { eventId: pick.id } } }, { members: { some: { userId: v.userId } } }] } : {}),
      },
      select: { id: true, name: true, leaderUserId: true },
    });
    const leaderIds = [...new Set(squadRows.map((s) => s.leaderUserId).filter((x): x is string => !!x))];
    const leaderDiscord = plan?.leaderDiscordId ?? pick.organizerId;
    const users = await prisma.user.findMany({
      where: { OR: [{ id: { in: leaderIds } }, { discordId: leaderDiscord }] },
      select: { id: true, discordId: true, username: true, globalName: true },
    });
    const nm = (u?: { username: string; globalName: string | null }) => (u ? (u.globalName ?? u.username) : null);
    const needs: MyNeed[] = (plan?.loadout ?? [])
      .filter((l) => l.perMember)
      .map((l) => {
        const declared = have.get(l.assetId) ?? 0;
        return {
          assetId: l.assetId,
          label: l.label.length > 0 ? l.label : (gearName.get(l.assetId) ?? 'Objet'),
          needed: l.quantity,
          declared,
          missing: Math.max(l.quantity - declared, 0),
          alternative: l.alternative,
        };
      });
    const personal = (plan?.checklist ?? [])
      .filter((c) => c.scope === 'PERSONAL')
      .map((c) => ({ id: c.id, label: c.label, done: c.ticks.length > 0 }));
    const team = (plan?.checklist ?? []).filter((c) => c.scope === 'TEAM');
    next = {
      eventId: pick.id,
      title: pick.title,
      startsAt: pick.startsAt,
      endsAt: pick.endsAt,
      kind: plan?.kind ?? 'other',
      kindLabel: plan && plan.kind in KIND_LABEL ? KIND_LABEL[plan.kind as keyof typeof KIND_LABEL] : 'Autre',
      lifecycle: (plan?.lifecycle) ?? null,
      lifecycleLabel: plan ? LIFECYCLE_LABEL[plan.lifecycle] : null,
      difficulty: plan?.difficulty ?? null,
      mainObjective: plan?.objectives.find((o) => o.isMain)?.label ?? null,
      briefing: (plan?.briefing ?? pick.description).slice(0, 1500),
      prerequisites: plan?.prerequisites ?? '',
      leaderName: nm(users.find((u) => u.discordId === leaderDiscord)) ?? pick.organizerName,
      myResponse: resp.get(pick.id) ?? null,
      mySlot: slot.get(pick.id) ?? null,
      registered: mine.some((e) => e.id === pick.id),
      squads: squadRows.map((s) => ({ id: s.id, name: s.name, leaderName: nm(users.find((u) => u.id === s.leaderUserId)) })),
      needs,
      personalChecklist: personal,
      teamChecklist: { done: team.filter((c) => c.doneAt).length, total: team.length },
      readiness: personalReadiness(personal, needs),
    };
  }

  const missions = missionRows.map((m) => ({
    ...m,
    overdue: m.dueAt !== null && m.dueAt.getTime() < now.getTime(),
  }));
  const count = (k: string) => avail.find((a) => a.kind === k)?._count ?? 0;
  return {
    now,
    next,
    later: (mine.length ? mine : open)
      .filter((e) => e.id !== pick?.id)
      .slice(0, 3)
      .map((e) => ({ eventId: e.id, title: e.title, startsAt: e.startsAt })),
    missions,
    gear: gearRows.map((g) => ({ assetId: g.assetId, label: gearName.get(g.assetId) ?? 'Objet', quantity: g.quantity })),
    availability: { weekly: count('WEEKLY'), oneOff: count('ONEOFF') + count('UNAVAILABLE'), hasPreference: pref !== null },
    progression: {
      href: '/progression?vue=defis',
      note: 'Participer réellement à une opération (présence marquée) peut faire avancer vos objectifs ; s’inscrire ou préparer ne donne aucune expérience.',
    },
  };
}

// ======================================================================================================== synthèse collective
export type IssueCode =
  'no_leader' | 'under_staffed' | 'uncertain' | 'needs_missing' | 'not_ready' | 'no_owner_mission' | 'unprepared' | 'conflict';
export interface TeamIssue {
  code: IssueCode;
  label: string;
  count?: number;
  /** Action directe (lien interne uniquement). */
  action: { label: string; href: string };
}
export interface TeamReadiness {
  eventId: string;
  confirmed: { userId: string; name: string }[];
  uncertain: { userId: string; name: string }[];
  substitutes: { userId: string; name: string }[];
  members: { userId: string; name: string; slot: string; state: ReadinessState; score: number | null; missing: string[] }[];
  readyCount: number;
  toPrepareCount: number;
  uncoveredNeeds: { assetId: string; label: string; missing: number }[];
  conflicts: { userId: string; name: string; otherEventId: string; otherTitle: string }[];
  unownedMissions: { id: string; title: string }[];
  objectives: { id: string; label: string; isMain: boolean; prepared: boolean }[];
  issues: TeamIssue[];
  capacity: { min: number | null; max: number | null; confirmed: number };
}

/** Synthèse pour qui GÈRE l'opération (sinon null → 404 côté API). Aucune donnée financière ni disponibilité nominative. */
export async function teamReadiness(prisma: PrismaClient, v: PlanViewer, eventId: string): Promise<TeamReadiness | null> {
  if (!v.permissions.has('events.view')) return null;
  const ev = await prisma.clanEvent.findFirst({
    where: { AND: [{ id: eventId }, visibleFilter(v.roleIds, v.permissions.has('events.update'))] },
    include: {
      plan: {
        include: { objectives: { orderBy: { position: 'asc' } }, checklist: { include: { ticks: true } }, loadout: true, roster: true },
      },
    },
  });
  if (!ev?.plan || !canManageEvent(v.permissions, v.discordId, ev)) return null;
  const plan = ev.plan;
  const parts = await prisma.clanEventParticipation.findMany({
    where: { eventId, response: { in: ['PRESENT', 'MAYBE'] } },
    select: { memberDiscordId: true, response: true },
  });
  const users = await prisma.user.findMany({
    where: {
      OR: [{ discordId: { in: parts.map((p) => p.memberDiscordId) } }, { id: { in: plan.roster.map((r) => r.userId) } }],
      inGuild: true,
    },
    select: { id: true, discordId: true, username: true, globalName: true },
  });
  const name = (u: { username: string; globalName: string | null }) => u.globalName ?? u.username;
  const byDiscord = new Map(users.map((u) => [u.discordId, u]));
  const rosterBy = new Map(plan.roster.map((r) => [r.userId, r.slot]));
  const confirmed = users
    .filter((u) => parts.some((p) => p.memberDiscordId === u.discordId && p.response === 'PRESENT'))
    .map((u) => ({ userId: u.id, name: name(u) }));
  const uncertain = users
    .filter((u) => parts.some((p) => p.memberDiscordId === u.discordId && p.response === 'MAYBE'))
    .map((u) => ({ userId: u.id, name: name(u) }));
  const substitutes = users.filter((u) => rosterBy.get(u.id) === 'SUBSTITUTE').map((u) => ({ userId: u.id, name: name(u) }));
  const primaries = users.filter((u) => rosterBy.get(u.id) === 'PRIMARY');
  const watched = primaries.length ? primaries : users.filter((u) => confirmed.some((c) => c.userId === u.id));

  const gear = watched.length
    ? await prisma.memberGear.findMany({
        where: { userId: { in: watched.map((u) => u.id) } },
        select: { userId: true, assetId: true, quantity: true },
      })
    : [];
  const perMember = plan.loadout.filter((l) => l.perMember);
  const personalItems = plan.checklist.filter((c) => c.scope === 'PERSONAL');
  const members = watched.map((u) => {
    const mine = new Map(gear.filter((g) => g.userId === u.id).map((g) => [g.assetId, g.quantity]));
    const needs = perMember.map((l) => ({ needed: l.quantity, declared: mine.get(l.assetId) ?? 0, label: l.label }));
    const r = personalReadiness(
      personalItems.map((c) => ({ done: c.ticks.some((t) => t.userId === u.id) })),
      needs,
    );
    return {
      userId: u.id,
      name: name(u),
      slot: rosterBy.get(u.id) ?? 'REGISTERED',
      state: r.state,
      score: r.score,
      missing: needs.filter((n) => n.declared < n.needed).map((n) => n.label),
    };
  });
  const total = Math.max(watched.length, 1);
  const uncoveredNeeds = plan.loadout
    .map((l) => {
      const needed = l.quantity * (l.perMember ? total : 1);
      const have = gear.filter((g) => g.assetId === l.assetId).reduce((a, g) => a + g.quantity, 0);
      return { assetId: l.assetId, label: l.label, missing: Math.max(needed - have, 0) };
    })
    .filter((n) => n.missing > 0);

  // Conflits horaires : un membre retenu/inscrit « présent » sur une autre opération qui se chevauche.
  const overlapping = await prisma.clanEventParticipation.findMany({
    where: {
      response: 'PRESENT',
      memberDiscordId: { in: watched.map((u) => u.discordId) },
      eventId: { not: eventId },
      event: { status: 'OPEN', startsAt: { lt: ev.endsAt }, endsAt: { gt: ev.startsAt } },
    },
    select: { memberDiscordId: true, eventId: true, event: { select: { title: true, roles: { select: { roleId: true } } } } },
  });
  const conflicts = overlapping
    .filter(
      (o) => o.event.roles.length === 0 || o.event.roles.some((r) => v.roleIds.includes(r.roleId)) || v.permissions.has('events.update'),
    )
    .map((o) => ({
      userId: byDiscord.get(o.memberDiscordId)!.id,
      name: name(byDiscord.get(o.memberDiscordId)!),
      otherEventId: o.eventId,
      otherTitle: o.event.title,
    }));

  const unownedMissions = await prisma.mission.findMany({
    where: { eventId, status: { not: 'DONE' }, assigneeUserId: null },
    select: { id: true, title: true },
    take: 20,
  });
  const nothingPrepared = plan.loadout.length === 0 && plan.checklist.filter((c) => c.scope === 'TEAM').length === 0;
  const objectives = plan.objectives.map((o) => ({ id: o.id, label: o.label, isMain: o.isMain, prepared: !nothingPrepared }));

  const toPrepare = members.filter((m) => m.state === 'low' || m.state === 'partial' || m.state === 'unknown');
  const issues: TeamIssue[] = [];
  const op = `/commandement/operations/${eventId}`;
  if (!plan.leaderDiscordId)
    issues.push({ code: 'no_leader', label: 'Aucun responsable désigné', action: { label: 'Désigner', href: op } });
  if (plan.minParticipants && confirmed.length < plan.minParticipants)
    issues.push({
      code: 'under_staffed',
      label: `Effectif insuffisant : ${confirmed.length} sur ${plan.minParticipants} minimum`,
      action: { label: 'Voir les inscrits', href: op },
    });
  if (uncertain.length > 0)
    issues.push({
      code: 'uncertain',
      label: `${uncertain.length} participant(s) incertain(s)`,
      count: uncertain.length,
      action: { label: 'Choisir les participants', href: op },
    });
  if (uncoveredNeeds.length > 0)
    issues.push({
      code: 'needs_missing',
      label: `${uncoveredNeeds.length} besoin(s) matériel(s) non couvert(s)`,
      count: uncoveredNeeds.length,
      action: { label: 'Ouvrir l’équipement', href: op },
    });
  if (toPrepare.length > 0)
    issues.push({
      code: 'not_ready',
      label: `${toPrepare.length} membre(s) à préparer`,
      count: toPrepare.length,
      action: { label: 'Voir la préparation', href: op },
    });
  if (unownedMissions.length > 0)
    issues.push({
      code: 'no_owner_mission',
      label: `${unownedMissions.length} mission(s) sans responsable`,
      count: unownedMissions.length,
      action: { label: 'Assigner', href: '/commandement?vue=missions' },
    });
  if (nothingPrepared && plan.objectives.length > 0)
    issues.push({
      code: 'unprepared',
      label: 'Objectifs sans préparation (ni équipement, ni case d’équipe)',
      action: { label: 'Préparer', href: op },
    });
  if (conflicts.length > 0)
    issues.push({
      code: 'conflict',
      label: `${conflicts.length} conflit(s) horaire(s)`,
      count: conflicts.length,
      action: { label: 'Voir le calendrier', href: '/commandement?vue=calendrier' },
    });

  return {
    eventId,
    confirmed,
    uncertain,
    substitutes,
    members,
    readyCount: members.filter((m) => m.state === 'ready').length,
    toPrepareCount: toPrepare.length,
    uncoveredNeeds,
    conflicts,
    unownedMissions,
    objectives,
    issues,
    capacity: { min: plan.minParticipants, max: ev.capacity, confirmed: confirmed.length },
  };
}
