import type { Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { canManageEvent, requestDiscordRefresh, visibleFilter, type EventActor } from '../events/service';
import type { PermissionKey } from '../permissions';
import { cleanText } from '../text';
import {
  canTransition,
  equipmentNeeds,
  isDifficulty,
  isOperationKind,
  readinessScore,
  readinessState,
  templateOf,
  type Lifecycle,
  type NeedLine,
  type ReadinessState,
} from './templates';

type Perms = ReadonlySet<PermissionKey>;
export interface PlanViewer {
  discordId: string;
  userId: string;
  roleIds: readonly string[];
  permissions: Perms;
}
export type PlanFail = 'not_found' | 'forbidden' | 'conflict' | 'invalid' | 'cancelled' | 'bad_state' | 'not_started' | 'too_many';
export type PlanResult<T = object> = ({ ok: true } & T) | { ok: false; code: PlanFail; message?: string };

const MAX_ITEMS = 40;
const txt = (s: string | undefined, max: number): string => cleanText(s ?? '').slice(0, max);
/** Texte long (briefing, prérequis) : les retours à la ligne sont conservés. */
const txtLines = (s: string | undefined, max: number): string => cleanText(s ?? '', { multiline: true }).slice(0, max);
const lock = (tx: Prisma.TransactionClient, id: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'clanevent:' + id}, 0))`;

/**
 * Plafond d'opérations aux inscriptions ouvertes en même temps (réglage `maxOpenSignups`). Appelé sous un verrou global pour que deux
 * ouvertures simultanées ne dépassent jamais la limite. Les opérations déjà ouvertes ne sont jamais fermées par ce contrôle.
 */
export async function lockOpenSignups(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('command:open-signups', 0))`;
}
export async function openSignupsFull(
  tx: Prisma.TransactionClient,
  now: Date,
  exceptEventId?: string,
): Promise<{ full: boolean; max: number }> {
  const settings = await tx.commandSettings.findUnique({ where: { id: 'command' }, select: { maxOpenSignups: true } });
  const max = settings?.maxOpenSignups ?? 8;
  const open = await tx.operationPlan.count({
    where: {
      lifecycle: 'REGISTRATION',
      ...(exceptEventId ? { eventId: { not: exceptEventId } } : {}),
      event: { status: 'OPEN', endsAt: { gt: now } },
    },
  });
  return { full: open >= max, max };
}
export const signupsFullMessage = (max: number): string =>
  `${max} opérations ont déjà leurs inscriptions ouvertes (limite réglée par les responsables). Clôturez-en une ou enregistrez celle-ci comme « planifiée ».`;

/** Opération visible du lecteur (jamais 403 : une opération invisible n'existe pas). */
async function visibleEvent(tx: Prisma.TransactionClient | PrismaClient, v: PlanViewer, eventId: string) {
  if (!v.permissions.has('events.view')) return null;
  return tx.clanEvent.findFirst({ where: { AND: [{ id: eventId }, visibleFilter(v.roleIds, v.permissions.has('events.update'))] } });
}

export interface PlanInput {
  kind?: string;
  templateKey?: string | null;
  difficulty?: string;
  prerequisites?: string;
  briefing?: string;
  minParticipants?: number | null;
  /** Estimation en argent virtuel (chaîne d'entiers) — jamais une écriture financière. */
  budgetEstimate?: string | null;
  leaderDiscordId?: string | null;
  objectives?: { id?: string; label: string; isMain: boolean }[];
  checklist?: { id?: string; scope: 'TEAM' | 'PERSONAL'; label: string }[];
  loadout?: {
    id?: string;
    assetId: string;
    label: string;
    quantity: number;
    perMember: boolean;
    alternative?: string | null;
    squadId?: string | null;
  }[];
  squadIds?: string[];
}

/** Crée ou met à jour le plan. Réservé à qui gère l'opération ; concurrence optimiste par `expectedVersion` (absent = création). */
/** Contrôles sans accès à la base (réutilisés par la création guidée avant d'ouvrir sa transaction). */
export function precheckPlan(input: PlanInput): PlanResult | null {
  if (input.budgetEstimate !== null && input.budgetEstimate !== undefined && !/^\d{1,15}$/.test(input.budgetEstimate))
    return { ok: false, code: 'invalid', message: 'Budget estimé invalide.' };
  if (input.kind !== undefined && !isOperationKind(input.kind)) return { ok: false, code: 'invalid', message: 'Catégorie inconnue.' };
  if (input.difficulty !== undefined && !isDifficulty(input.difficulty))
    return { ok: false, code: 'invalid', message: 'Difficulté inconnue.' };
  if ((input.objectives?.length ?? 0) > MAX_ITEMS || (input.checklist?.length ?? 0) > MAX_ITEMS || (input.loadout?.length ?? 0) > MAX_ITEMS)
    return { ok: false, code: 'too_many' };
  if (input.loadout?.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 999))
    return { ok: false, code: 'invalid', message: 'Quantité invalide.' };
  return null;
}

export async function savePlan(
  prisma: PrismaClient,
  actor: EventActor,
  perms: Perms,
  eventId: string,
  input: PlanInput,
  expectedVersion: number | null,
): Promise<PlanResult<{ version: number }>> {
  const bad = precheckPlan(input);
  if (bad) return bad as PlanResult<{ version: number }>;
  return prisma.$transaction((tx) => savePlanInTx(tx, actor, perms, eventId, input, expectedVersion));
}

/** Corps de l'enregistrement, dans une transaction déjà ouverte (la création guidée écrit l'opération et son plan d'un seul bloc). */
export async function savePlanInTx(
  tx: Prisma.TransactionClient,
  actor: EventActor,
  perms: Perms,
  eventId: string,
  input: PlanInput,
  expectedVersion: number | null,
  /** État d'un plan CRÉÉ ici : une opération déjà ouverte aux réponses le reste (jamais fermée en silence). */
  initialLifecycle: Lifecycle = 'REGISTRATION',
): Promise<PlanResult<{ version: number }>> {
  {
    await lock(tx, eventId);
    const ev = await tx.clanEvent.findUnique({ where: { id: eventId }, include: { plan: true } });
    if (!ev || !canManageEvent(perms, actor.discordId, ev)) return { ok: false, code: 'not_found' } as const;
    if (ev.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    if (ev.plan && expectedVersion !== ev.plan.version) return { ok: false, code: 'conflict' } as const;
    if (!ev.plan && expectedVersion !== null) return { ok: false, code: 'conflict' } as const;

    // Le budget estimé est une donnée financière : seul un membre qui peut consulter les finances peut le renseigner.
    if (input.budgetEstimate !== undefined && !perms.has('contributions.view'))
      return { ok: false, code: 'forbidden', message: 'Le budget estimé exige le droit de consulter les finances.' } as const;
    if (input.loadout?.length) {
      const squadRefs = [...new Set(input.loadout.flatMap((l) => (l.squadId ? [l.squadId] : [])))];
      if (squadRefs.length && (await tx.squad.count({ where: { id: { in: squadRefs } } })) !== squadRefs.length)
        return { ok: false, code: 'invalid', message: 'Escouade inconnue dans l’équipement.' } as const;
      const known = await tx.gameAsset.findMany({
        where: { id: { in: [...new Set(input.loadout.map((l) => l.assetId))] } },
        select: { id: true },
      });
      if (known.length !== new Set(input.loadout.map((l) => l.assetId)).size)
        return { ok: false, code: 'invalid', message: 'Objet inconnu du catalogue.' } as const;
    }
    if (input.squadIds?.length) {
      const n = await tx.squad.count({ where: { id: { in: input.squadIds }, active: true } });
      if (n !== new Set(input.squadIds).size) return { ok: false, code: 'invalid', message: 'Escouade inconnue ou inactive.' } as const;
    }
    const tpl = templateOf(input.templateKey ?? undefined);
    const data = {
      kind: input.kind ?? tpl?.key ?? ev.plan?.kind ?? 'other',
      templateKey: input.templateKey === undefined ? undefined : (tpl?.key ?? null),
      difficulty: input.difficulty ?? ev.plan?.difficulty ?? tpl?.difficulty ?? 'STANDARD',
      prerequisites: input.prerequisites === undefined ? undefined : txtLines(input.prerequisites, 1000),
      briefing: input.briefing === undefined ? undefined : txtLines(input.briefing, 4000),
      minParticipants: input.minParticipants,
      budgetEstimate: input.budgetEstimate === undefined ? undefined : input.budgetEstimate,
      leaderDiscordId: input.leaderDiscordId,
      updatedBy: actor.discordId,
    };
    const plan = ev.plan
      ? await tx.operationPlan.update({ where: { eventId }, data: { ...data, version: { increment: 1 } } })
      : await tx.operationPlan.create({ data: { eventId, ...data, templateKey: data.templateKey ?? null, lifecycle: initialLifecycle } });

    if (input.objectives) {
      const keep = input.objectives.flatMap((o) => (o.id ? [o.id] : []));
      await tx.operationObjective.deleteMany({ where: { eventId, id: { notIn: keep } } });
      for (const [i, o] of input.objectives.entries()) {
        const label = txt(o.label, 200);
        if (!label) continue;
        if (o.id) await tx.operationObjective.updateMany({ where: { id: o.id, eventId }, data: { label, isMain: o.isMain, position: i } });
        else await tx.operationObjective.create({ data: { eventId, label, isMain: o.isMain, position: i } });
      }
    }
    if (input.checklist) {
      const keep = input.checklist.flatMap((o) => (o.id ? [o.id] : []));
      await tx.operationChecklistItem.deleteMany({ where: { eventId, id: { notIn: keep } } });
      for (const [i, o] of input.checklist.entries()) {
        const label = txt(o.label, 200);
        if (!label) continue;
        if (o.id) await tx.operationChecklistItem.updateMany({ where: { id: o.id, eventId }, data: { label, position: i } });
        else await tx.operationChecklistItem.create({ data: { eventId, label, scope: o.scope, position: i } });
      }
    }
    if (input.loadout) {
      await tx.operationLoadoutItem.deleteMany({ where: { eventId } });
      for (const [i, l] of input.loadout.entries())
        await tx.operationLoadoutItem.create({
          data: {
            eventId,
            assetId: l.assetId,
            label: txt(l.label, 120),
            quantity: l.quantity,
            perMember: l.perMember,
            alternative: l.alternative ? txt(l.alternative, 120) : null,
            squadId: l.squadId ?? null,
            position: i,
          },
        });
    }
    if (input.squadIds) {
      await tx.operationSquad.deleteMany({ where: { eventId } });
      for (const squadId of new Set(input.squadIds)) await tx.operationSquad.create({ data: { eventId, squadId } });
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: ev.plan ? 'operation.plan_updated' : 'operation.plan_created',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: eventId,
      details: { fields: Object.keys(input) },
      ip: actor.ip ?? null,
    });
    await requestDiscordRefresh(tx, eventId); // l'annonce existante est modifiée, jamais republiée
    return { ok: true, version: plan.version } as const;
  }
}

/** Cycle de vie manuel. `DONE` exige que l'opération ait commencé ; `CANCELLED` passe par `cancelEvent` (avis aux participants). */
export async function setLifecycle(
  prisma: PrismaClient,
  actor: EventActor,
  perms: Perms,
  eventId: string,
  to: Lifecycle,
  now: Date,
): Promise<PlanResult<{ lifecycle: Lifecycle }>> {
  if (to === 'CANCELLED') return { ok: false, code: 'bad_state', message: 'Pour annuler, utilisez l’annulation de l’opération.' };
  return prisma.$transaction(async (tx) => {
    if (to === 'REGISTRATION') await lockOpenSignups(tx);
    await lock(tx, eventId);
    const ev = await tx.clanEvent.findUnique({ where: { id: eventId }, include: { plan: true } });
    if (!ev?.plan || !canManageEvent(perms, actor.discordId, ev)) return { ok: false, code: 'not_found' } as const;
    if (ev.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    const from = ev.plan.lifecycle;
    if (to === 'REGISTRATION' && from !== 'REGISTRATION') {
      const cap = await openSignupsFull(tx, now, eventId);
      if (cap.full) return { ok: false, code: 'too_many', message: signupsFullMessage(cap.max) } as const;
    }
    if (!canTransition(from, to))
      return { ok: false, code: 'bad_state', message: 'Ce changement d’état n’est pas possible depuis l’état actuel.' } as const;
    if ((to === 'IN_PROGRESS' || to === 'DONE') && ev.startsAt > now) return { ok: false, code: 'not_started' } as const;
    await tx.operationPlan.update({
      where: { eventId },
      data: { lifecycle: to, version: { increment: 1 }, updatedBy: actor.discordId },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'operation.lifecycle',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: eventId,
      details: { from, to },
      ip: actor.ip ?? null,
    });
    await requestDiscordRefresh(tx, eventId);
    return { ok: true, lifecycle: to } as const;
  });
}

/**
 * Participants VALIDÉS par le responsable (titulaires/remplaçants). Distinct de l'inscription (`ClanEventParticipation`) et de la
 * présence réelle (`attendance`). Un membre qui a répondu « absent » ou n'a pas répondu ne peut pas être retenu. Aucune expérience.
 */
export async function setRoster(
  prisma: PrismaClient,
  actor: EventActor,
  perms: Perms,
  eventId: string,
  entries: { userId: string; slot: 'PRIMARY' | 'SUBSTITUTE'; squadId?: string | null }[],
  /** Version du plan lue par l'éditeur : une composition modifiée entre-temps par un autre responsable est refusée (409), jamais écrasée. */
  expectedVersion?: number | null,
): Promise<PlanResult<{ count: number; version: number }>> {
  if (entries.length > 100 || new Set(entries.map((e) => e.userId)).size !== entries.length) return { ok: false, code: 'invalid' };
  return prisma.$transaction(async (tx) => {
    await lock(tx, eventId);
    const ev = await tx.clanEvent.findUnique({ where: { id: eventId }, include: { plan: true } });
    if (!ev?.plan || !canManageEvent(perms, actor.discordId, ev)) return { ok: false, code: 'not_found' } as const;
    if (ev.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    if (expectedVersion !== undefined && expectedVersion !== null && expectedVersion !== ev.plan.version)
      return { ok: false, code: 'conflict' } as const;
    const users = await tx.user.findMany({ where: { id: { in: entries.map((e) => e.userId) } }, select: { id: true, discordId: true } });
    if (users.length !== entries.length) return { ok: false, code: 'invalid', message: 'Membre inconnu.' } as const;
    const resp = await tx.clanEventParticipation.findMany({
      where: { eventId, memberDiscordId: { in: users.map((u) => u.discordId) }, response: { in: ['PRESENT', 'MAYBE'] } },
      select: { memberDiscordId: true },
    });
    if (resp.length !== entries.length)
      return { ok: false, code: 'invalid', message: 'Seuls les membres inscrits (présent ou peut-être) peuvent être retenus.' } as const;
    const primaries = entries.filter((e) => e.slot === 'PRIMARY').length;
    if (ev.capacity !== null && primaries > ev.capacity)
      return { ok: false, code: 'invalid', message: 'Plus de titulaires que de places.' } as const;
    await tx.operationRosterEntry.deleteMany({ where: { eventId } });
    for (const e of entries)
      await tx.operationRosterEntry.create({
        data: { eventId, userId: e.userId, slot: e.slot, squadId: e.squadId ?? null, addedBy: actor.discordId },
      });
    const bumped = await tx.operationPlan.update({ where: { eventId }, data: { version: { increment: 1 } }, select: { version: true } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'operation.roster_set',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: eventId,
      details: { count: entries.length },
      ip: actor.ip ?? null,
    });
    return { ok: true, count: entries.length, version: bumped.version } as const;
  });
}

/** Case d'équipe (responsable) ou case personnelle (chaque membre, pour lui seul). */
export async function tickChecklist(
  prisma: PrismaClient,
  v: PlanViewer,
  eventId: string,
  itemId: string,
  done: boolean,
  now: Date,
): Promise<PlanResult> {
  return prisma.$transaction(async (tx) => {
    const ev = await visibleEvent(tx, v, eventId);
    if (!ev) return { ok: false, code: 'not_found' } as const;
    if (ev.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    const item = await tx.operationChecklistItem.findFirst({ where: { id: itemId, eventId } });
    if (!item) return { ok: false, code: 'not_found' } as const;
    if (item.scope === 'PERSONAL') {
      if (!v.permissions.has('events.respond')) return { ok: false, code: 'forbidden' } as const;
      if (done)
        await tx.operationChecklistTick.upsert({
          where: { itemId_userId: { itemId, userId: v.userId } },
          create: { itemId, userId: v.userId, doneAt: now },
          update: {},
        });
      else await tx.operationChecklistTick.deleteMany({ where: { itemId, userId: v.userId } });
    } else {
      if (!canManageEvent(v.permissions, v.discordId, ev)) return { ok: false, code: 'not_found' } as const;
      await tx.operationChecklistItem.update({
        where: { id: itemId },
        data: { doneAt: done ? now : null, doneBy: done ? v.discordId : null },
      });
    }
    return { ok: true } as const;
  });
}

export interface DebriefInput {
  difficulties?: string;
  lessons?: string;
  suggestions?: string;
  financialNote?: string;
  objectives?: { id: string; status: 'DONE' | 'MISSED' | 'OPEN' }[];
}
/** Débriefing : après le début de l'opération. La note financière n'est lue ni écrite sans `contributions.view`. */
export async function saveDebrief(
  prisma: PrismaClient,
  actor: EventActor,
  perms: Perms,
  eventId: string,
  input: DebriefInput,
  now: Date,
): Promise<PlanResult> {
  return prisma.$transaction(async (tx) => {
    await lock(tx, eventId);
    const ev = await tx.clanEvent.findUnique({ where: { id: eventId }, include: { plan: true } });
    if (!ev?.plan || !canManageEvent(perms, actor.discordId, ev)) return { ok: false, code: 'not_found' } as const;
    if (ev.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    if (ev.startsAt > now) return { ok: false, code: 'not_started' } as const;
    const canFin = perms.has('contributions.view');
    const base = {
      difficulties: input.difficulties === undefined ? undefined : txt(input.difficulties, 3000),
      lessons: input.lessons === undefined ? undefined : txt(input.lessons, 3000),
      suggestions: input.suggestions === undefined ? undefined : txt(input.suggestions, 3000),
      financialNote: canFin && input.financialNote !== undefined ? txt(input.financialNote, 1000) : undefined,
    };
    await tx.operationDebrief.upsert({
      where: { eventId },
      create: { eventId, writtenBy: actor.discordId, ...Object.fromEntries(Object.entries(base).filter(([, x]) => x !== undefined)) },
      update: base,
    });
    for (const o of input.objectives ?? [])
      await tx.operationObjective.updateMany({ where: { id: o.id, eventId }, data: { status: o.status } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'operation.debriefed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'event',
      targetId: eventId,
      details: { financial: canFin && input.financialNote !== undefined },
      ip: actor.ip ?? null,
    });
    return { ok: true } as const;
  });
}

export interface PlanView {
  eventId: string;
  kind: string;
  templateKey: string | null;
  difficulty: string;
  lifecycle: Lifecycle;
  prerequisites: string;
  briefing: string;
  minParticipants: number | null;
  /** Null sans `contributions.view`. */
  budgetEstimate: string | null;
  leaderDiscordId: string | null;
  version: number;
  recurrenceGroupId: string | null;
  objectives: { id: string; label: string; isMain: boolean; status: string }[];
  checklist: { id: string; scope: string; label: string; done: boolean; progress?: string }[];
  loadout: { id: string; assetId: string; label: string; quantity: number; perMember: boolean; alternative: string | null }[];
  needs: NeedLine[];
  squads: { id: string; name: string }[];
  roster: { userId: string; name: string; slot: string; attended: string | null }[];
  registrations: { present: number; maybe: number; absent: number };
  readiness: { score: number | null; state: ReadinessState };
  debrief: { difficulties: string; lessons: string; suggestions: string; financialNote: string | null; updatedAt: Date } | null;
  canManage: boolean;
  /** Gestionnaires : membres inscrits (présent / peut-être) pouvant être retenus. */
  candidates: { userId: string; name: string; response: string }[];
}

/** Vue complète du plan, filtrée par les droits du lecteur (invisible → null). */
export async function getPlanView(prisma: PrismaClient, v: PlanViewer, eventId: string): Promise<PlanView | null> {
  const ev = await visibleEvent(prisma, v, eventId);
  if (!ev) return null;
  const plan = await prisma.operationPlan.findUnique({
    where: { eventId },
    include: {
      objectives: { orderBy: { position: 'asc' } },
      checklist: { orderBy: { position: 'asc' }, include: { ticks: true } },
      loadout: { orderBy: { position: 'asc' } },
      roster: true,
      squads: { include: { squad: { select: { id: true, name: true } } } },
      debrief: true,
    },
  });
  if (!plan) return null;
  const canManage = canManageEvent(v.permissions, v.discordId, ev);
  const canFin = v.permissions.has('contributions.view');
  const [users, parts] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: plan.roster.map((r) => r.userId) } },
      select: { id: true, discordId: true, username: true, globalName: true },
    }),
    prisma.clanEventParticipation.findMany({ where: { eventId }, select: { memberDiscordId: true, response: true, attendance: true } }),
  ]);
  const byUser = new Map(users.map((u) => [u.id, u]));
  const att = new Map(parts.map((p) => [p.memberDiscordId, p.attendance]));
  const primaryUserIds = plan.roster.filter((r) => r.slot === 'PRIMARY').map((r) => r.userId);
  const gear = primaryUserIds.length
    ? await prisma.memberGear.findMany({ where: { userId: { in: primaryUserIds } }, select: { assetId: true, quantity: true } })
    : [];
  const rawNeeds = equipmentNeeds(
    plan.loadout,
    Math.max(primaryUserIds.length, parts.filter((p) => p.response === 'PRESENT').length),
    gear,
  );
  // Hors gestionnaires, jamais la quantité déclarée par un membre (avec un seul titulaire elle l'identifierait) : couvert ou non, rien de plus.
  const needs = canManage ? rawNeeds : rawNeeds.map((n) => (n.missing === 0 ? n : { ...n, available: 0, missing: n.needed }));
  const team = plan.checklist.filter((c) => c.scope === 'TEAM');
  const score = readinessScore({
    teamDone: team.filter((c) => c.doneAt).length,
    teamTotal: team.length,
    needs,
    rosterCount: primaryUserIds.length,
    minParticipants: plan.minParticipants,
  });
  return {
    eventId,
    kind: plan.kind,
    templateKey: plan.templateKey,
    difficulty: plan.difficulty,
    lifecycle: plan.lifecycle,
    prerequisites: plan.prerequisites,
    briefing: plan.briefing,
    minParticipants: plan.minParticipants,
    budgetEstimate: canFin && plan.budgetEstimate !== null ? plan.budgetEstimate.toFixed(0) : null,
    leaderDiscordId: plan.leaderDiscordId,
    version: plan.version,
    recurrenceGroupId: plan.recurrenceGroupId,
    objectives: plan.objectives.map((o) => ({ id: o.id, label: o.label, isMain: o.isMain, status: o.status })),
    checklist: plan.checklist.map((c) =>
      c.scope === 'PERSONAL'
        ? {
            id: c.id,
            scope: c.scope,
            label: c.label,
            done: c.ticks.some((t) => t.userId === v.userId),
            ...(canManage ? { progress: `${c.ticks.length}/${Math.max(plan.roster.length, 1)}` } : {}),
          }
        : { id: c.id, scope: c.scope, label: c.label, done: c.doneAt !== null },
    ),
    loadout: plan.loadout.map((l) => ({
      id: l.id,
      assetId: l.assetId,
      label: l.label,
      quantity: l.quantity,
      perMember: l.perMember,
      alternative: l.alternative,
    })),
    needs,
    squads: plan.squads.map((s) => s.squad),
    roster: plan.roster.map((r) => {
      const u = byUser.get(r.userId);
      return {
        userId: r.userId,
        name: u?.globalName ?? u?.username ?? 'Membre',
        slot: r.slot,
        attended: canManage && u ? (att.get(u.discordId) ?? null) : null,
      };
    }),
    registrations: {
      present: parts.filter((p) => p.response === 'PRESENT').length,
      maybe: parts.filter((p) => p.response === 'MAYBE').length,
      absent: parts.filter((p) => p.response === 'ABSENT').length,
    },
    readiness: { score, state: readinessState(score) },
    debrief: plan.debrief
      ? {
          difficulties: plan.debrief.difficulties,
          lessons: plan.debrief.lessons,
          suggestions: plan.debrief.suggestions,
          financialNote: canFin ? plan.debrief.financialNote : null,
          updatedAt: plan.debrief.updatedAt,
        }
      : null,
    canManage,
    candidates: canManage ? await candidatesOf(prisma, eventId) : [],
  };
}

async function candidatesOf(prisma: PrismaClient, eventId: string) {
  const parts = await prisma.clanEventParticipation.findMany({
    where: { eventId, response: { in: ['PRESENT', 'MAYBE'] } },
    select: { memberDiscordId: true, response: true },
  });
  const users = await prisma.user.findMany({
    where: { discordId: { in: parts.map((p) => p.memberDiscordId) }, inGuild: true },
    select: { id: true, discordId: true, username: true, globalName: true },
  });
  const resp = new Map(parts.map((p) => [p.memberDiscordId, p.response]));
  return users
    .map((u) => ({ userId: u.id, name: u.globalName ?? u.username, response: resp.get(u.discordId) ?? 'MAYBE' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Enseignements des débriefings d'opérations TERMINÉES de la même catégorie, visibles du lecteur. Rien n'est calculé ni inventé. */
export async function lessonsForKind(prisma: PrismaClient, v: PlanViewer, kind: string, now: Date, limit = 5) {
  if (!v.permissions.has('events.view')) return [];
  const rows = await prisma.operationDebrief.findMany({
    where: {
      plan: {
        kind,
        event: { AND: [visibleFilter(v.roleIds, v.permissions.has('events.update')), { status: 'OPEN', endsAt: { lt: now } }] },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: limit,
    select: { eventId: true, lessons: true, suggestions: true, plan: { select: { event: { select: { title: true, startsAt: true } } } } },
  });
  return rows
    .filter((r) => r.lessons || r.suggestions)
    .map((r) => ({
      eventId: r.eventId,
      title: r.plan.event.title,
      startsAt: r.plan.event.startsAt,
      lessons: r.lessons,
      suggestions: r.suggestions,
    }));
}
