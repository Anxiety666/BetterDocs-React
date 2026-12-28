import 'server-only';
import {
  REMINDER_OFFSETS,
  canManageEvent,
  cancelEvent,
  checkPublishTarget,
  createEvent,
  describeChannels,
  getEvent,
  getEventSettings,
  listParticipants,
  listPastEvents,
  listUpcomingEvents,
  markAttendance,
  myParticipation,
  parseParisLocal,
  participationStats,
  respondToEvent,
  setEventSettings,
  toParisLocal,
  updateEvent,
  validateEventInput,
  type EventInput,
  type EventResult,
  type PublishCheck,
  type Viewer,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { discordLinkState, loadContextOr503 } from './announcement-discord';
import { parseQuery, readJson, validationError } from './http';

const ID = /^[a-z0-9]{20,32}$/;
const snowflake = z.string().regex(/^\d{17,20}$/);
const MAX_BODY = 24 * 1024;
/** Permissions sensibles qui élargissent la lecture : fraîcheur de 10 s, comme pour les mutations. */
const SEES_ALL = ['events.update', 'events.create'] as const;
const MANAGE_ANY = ['events.create', 'events.update'] as const;

const fields = {
  title: z.string().max(400),
  description: z.string().max(8000),
  objective: z.string().max(1000),
  startsAtLocal: z.string().max(16),
  durationMinutes: z.number().int().nullable(),
  capacity: z.number().int().nullable(),
  roleIds: z.array(snowflake).max(25),
  organizerId: snowflake,
  reminderOffsets: z.array(z.number().int()).max(4),
};
const createSchema = z
  .object({
    title: fields.title,
    startsAtLocal: fields.startsAtLocal,
    description: fields.description.optional(),
    objective: fields.objective.optional(),
    durationMinutes: fields.durationMinutes.optional(),
    capacity: fields.capacity.optional(),
    roleIds: fields.roleIds.optional(),
    organizerId: fields.organizerId.optional(),
    reminderOffsets: fields.reminderOffsets.optional(),
    publishToDiscord: z.boolean().optional(),
  })
  .strict();
const updateSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    title: fields.title.optional(),
    startsAtLocal: fields.startsAtLocal.optional(),
    description: fields.description.optional(),
    objective: fields.objective.optional(),
    durationMinutes: fields.durationMinutes.optional(),
    capacity: fields.capacity.optional(),
    roleIds: fields.roleIds.optional(),
    organizerId: fields.organizerId.optional(),
    reminderOffsets: fields.reminderOffsets.optional(),
  })
  .strict();
const respondSchema = z.object({ response: z.enum(['PRESENT', 'ABSENT', 'MAYBE']) }).strict();
const cancelSchema = z.object({ expectedVersion: z.number().int().min(1) }).strict();
const attendanceSchema = z
  .object({
    entries: z
      .array(z.object({ memberId: snowflake, attendance: z.enum(['ATTENDED', 'NO_SHOW']).nullable() }).strict())
      .min(1)
      .max(500),
  })
  .strict();
const historyQuery = z
  .object({ page: z.coerce.number().int().min(1).max(10_000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(15) })
  .strict();
const settingsSchema = z
  .object({ channelId: snowflake.nullable().optional(), reminderOffsets: z.array(z.number().int()).max(4).optional() })
  .strict();

const viewerOf = (ctx: AuthContext, deps: Deps): Viewer => ({
  discordId: ctx.user.discordId,
  roleIds: ctx.roleIds,
  permissions: ctx.permissions,
  guildId: deps.config.guildId,
});
const actorOf = (ctx: AuthContext, ip: string) => ({ discordId: ctx.user.discordId, username: ctx.user.username, ip });

const REFUSALS: Record<Extract<PublishCheck, { ok: false }>['code'], string> = {
  channel_not_found: 'Le salon Discord des opérations est introuvable (supprimé ou inaccessible au bot).',
  missing_permissions: 'Le bot ne peut pas publier dans ce salon (il lui faut : voir le salon, envoyer des messages, intégrer des liens).',
  channel_not_private:
    'Cette opération est réservée à certains rôles, mais le salon Discord choisi est accessible à d’autres membres. Choisissez un salon réservé aux mêmes rôles dans « Réglages », ou ne la publiez pas sur Discord.',
  mention_not_allowed: 'Mention non autorisée.',
};

function respond(r: EventResult, status = 200): Response {
  if (r.ok) return jsonResponse({ event: r.event, ...(r.overCapacity ? { overCapacity: r.overCapacity } : {}) }, status);
  switch (r.code) {
    case 'not_found':
      return apiError(404, 'operation_introuvable', 'Cette opération est introuvable ou vous ne pouvez pas la modifier.');
    case 'forbidden':
      return apiError(403, 'permission_insuffisante', 'Vous ne pouvez pas choisir cet organisateur.');
    case 'cancelled':
      return apiError(409, 'operation_annulee', 'Cette opération est annulée.');
    case 'started':
      return apiError(409, 'operation_commencee', 'Cette opération a déjà commencé : elle ne peut plus être modifiée.');
    case 'organizer_unknown':
      return apiError(422, 'donnees_invalides', 'Organisateur introuvable (il doit être membre du serveur).');
    case 'invalid':
      return validationError(r.issues ?? []);
    case 'conflict':
      return jsonResponse(
        {
          erreur: 'conflit_version',
          message: 'Cette opération a été modifiée entre-temps. Rechargez-la avant de réessayer.',
          current: r.current,
        },
        409,
      );
  }
}

type Parsed = { ok: true; value: Partial<EventInput> } | { ok: false; response: Response };

function parseFields(raw: Record<string, unknown>, now: Date, partial: boolean): Parsed {
  const { startsAtLocal, ...rest } = raw as { startsAtLocal?: string } & Record<string, unknown>;
  let startsAt: Date | undefined;
  if (startsAtLocal !== undefined) {
    const p = parseParisLocal(startsAtLocal);
    if (!p.ok) return { ok: false, response: validationError([{ field: 'startsAt', message: p.message }]) };
    startsAt = p.date;
  }
  const checked = validateEventInput({ ...(rest as Partial<EventInput>), ...(startsAt ? { startsAt } : {}) }, now, { partial });
  if (!checked.ok) return { ok: false, response: validationError(checked.issues) };
  return { ok: true, value: checked.value };
}

/** GET /api/events — opérations à venir visibles pour les rôles ACTUELS du lecteur (calculés côté serveur). */
export async function handleListEvents(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES_ALL,
    userLimit: { name: 'events-list', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const now = deps.now();
  return jsonResponse({
    serverNow: now.toISOString(),
    events: await listUpcomingEvents(deps.prisma, viewerOf(g.ctx, deps), now),
  });
}

/**
 * GET /api/events/organizers — membres du serveur proposés comme organisateur. Réservé à `events.update` ET `members.view`
 * (même exposition que l'annuaire) : sans l'un des deux, 403 et le sélecteur n'est pas affiché.
 */
export async function handleEventOrganizers(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.update', 'members.view'],
    userLimit: { name: 'events-organizers', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, z.object({ q: z.string().trim().max(40).optional() }).strict());
  if (!q.ok) return q.response;
  const users = await deps.prisma.user.findMany({
    where: {
      inGuild: true,
      NOT: { discordId: { startsWith: 'anon_' } },
      ...(q.data.q
        ? { OR: [{ username: { contains: q.data.q, mode: 'insensitive' } }, { globalName: { contains: q.data.q, mode: 'insensitive' } }] }
        : {}),
    },
    orderBy: [{ globalName: 'asc' }, { username: 'asc' }],
    take: 100,
    select: { discordId: true, username: true, globalName: true },
  });
  return jsonResponse({ organizers: users.map((u) => ({ id: u.discordId, name: u.globalName ?? u.username })) });
}

/** GET /api/events/history — opérations terminées ou annulées + mon suivi (+ suivi par membre pour les gestionnaires). */
export async function handleEventHistory(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: SEES_ALL,
    userLimit: { name: 'events-history', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, historyQuery);
  if (!q.ok) return q.response;
  const now = deps.now();
  const v = viewerOf(g.ctx, deps);
  return jsonResponse({
    ...(await listPastEvents(deps.prisma, v, now, q.data)),
    mine: await myParticipation(deps.prisma, g.ctx.user.discordId, now),
    ...(g.ctx.permissions.has('events.update') ? { members: await participationStats(deps.prisma, v, now) } : {}),
  });
}

/** GET /api/events/{id} — détail + participants, uniquement si l'opération est visible du lecteur. */
export async function handleGetEvent(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view'],
    consider: [...SEES_ALL, 'contributions.view', 'members.view'],
    userLimit: { name: 'events-detail', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const v = viewerOf(g.ctx, deps);
  const [event, participants] = await Promise.all([
    getEvent(deps.prisma, v, id, deps.now()),
    listParticipants(deps.prisma, v, id, {
      viewerUserId: g.ctx.user.id,
      canFinance: g.ctx.permissions.has('contributions.view'),
      withAvatars: g.ctx.permissions.has('members.view'),
    }),
  ]);
  if (!event || !participants) return apiError(404, 'operation_introuvable', 'Cette opération est introuvable.');
  return jsonResponse({ serverNow: deps.now().toISOString(), event, participants });
}

/** POST /api/events/{id}/respond — « présent / absent / incertain », modifiable jusqu'au début. */
export async function handleRespondEvent(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.view', 'events.respond'],
    consider: SEES_ALL,
    mutate: true,
    userLimit: { name: 'events-respond', limit: 40, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, respondSchema, 1024);
  if (!body.ok) return body.response;
  const r = await respondToEvent(
    deps.prisma,
    { discordId: g.ctx.user.discordId, username: g.ctx.user.username, roleIds: g.ctx.roleIds, permissions: g.ctx.permissions, ip: g.ip },
    id,
    body.data.response,
    deps.now(),
    deps.config.guildId,
  );
  if (r.ok) return jsonResponse({ event: r.event });
  switch (r.code) {
    case 'not_found':
      return apiError(404, 'operation_introuvable', 'Cette opération est introuvable.');
    case 'cancelled':
      return apiError(409, 'operation_annulee', 'Cette opération est annulée.');
    case 'started':
      return apiError(409, 'operation_commencee', 'Cette opération a déjà commencé : les réponses sont closes.');
    case 'full':
      return apiError(409, 'operation_complete', 'Il n’y a plus de place. Répondez « Incertain » ou réessayez si quelqu’un se désiste.');
    case 'not_open':
      return apiError(409, 'inscriptions_fermees', 'Les inscriptions de cette opération ne sont pas encore ouvertes.');
    case 'forbidden':
      return apiError(403, 'permission_insuffisante', 'Vous n’avez pas le droit de répondre aux opérations.');
  }
}

async function checkDiscordTarget(deps: Deps, channelId: string, roleIds: readonly string[]): Promise<Response | null> {
  const loaded = await loadContextOr503(deps);
  if (!loaded.ok) return loaded.response;
  const check = checkPublishTarget(loaded.ctx, channelId, { targetRoleIds: roleIds, mentionRoleId: null });
  return check.ok ? null : apiError(409, 'publication_discord_refusee', REFUSALS[check.code]);
}

/** POST /api/events — crée une opération (organisateur = l'auteur, sauf `events.update`). */
export async function handleCreateEvent(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.create'],
    mutate: true,
    userLimit: { name: 'events-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, createSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const { publishToDiscord, ...raw } = body.data;
  const now = deps.now();
  const settings = await getEventSettings(deps.prisma);
  const parsed = parseFields(
    {
      description: '',
      objective: '',
      durationMinutes: null,
      capacity: null,
      roleIds: [],
      reminderOffsets: settings.reminderOffsets,
      ...raw,
    },
    now,
    false,
  );
  if (!parsed.ok) return parsed.response;
  const v = parsed.value;
  const input: EventInput = {
    title: v.title!,
    description: v.description ?? '',
    objective: v.objective ?? '',
    startsAt: v.startsAt!,
    durationMinutes: v.durationMinutes ?? null,
    capacity: v.capacity ?? null,
    roleIds: v.roleIds ?? [],
    organizerId: v.organizerId,
    reminderOffsets: v.reminderOffsets ?? [],
  };
  let channelId: string | null = null;
  if (publishToDiscord) {
    if (!settings.channelId)
      return apiError(409, 'salon_non_configure', 'Aucun salon Discord n’est configuré pour les opérations (réglage « Salon Discord »).');
    const refused = await checkDiscordTarget(deps, settings.channelId, input.roleIds);
    if (refused) return refused;
    channelId = settings.channelId;
  }
  return respond(
    await createEvent(deps.prisma, actorOf(g.ctx, g.ip), input, now, {
      perms: g.ctx.permissions,
      guildId: deps.config.guildId,
      discordChannelId: channelId,
    }),
    201,
  );
}

/** PATCH /api/events/{id} — date, heure, durée, places, texte, rôles. Date/heure/places modifiées : les participants sont prévenus. */
export async function handleUpdateEvent(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [],
    anyOf: MANAGE_ANY,
    mutate: true,
    userLimit: { name: 'events-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, updateSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const { expectedVersion, ...raw } = body.data;
  if (Object.keys(raw).length === 0) return apiError(400, 'requete_invalide', 'Aucune modification demandée.');
  const now = deps.now();
  const parsed = parseFields(raw, now, true);
  if (!parsed.ok) return parsed.response;
  if (parsed.value.roleIds) {
    // Droit de gérer CETTE opération vérifié AVANT tout appel Discord : 404 uniforme, aucun indice d'existence.
    const ev = await deps.prisma.clanEvent.findUnique({ where: { id }, select: { organizerId: true } });
    if (!ev || !canManageEvent(g.ctx.permissions, g.ctx.user.discordId, ev)) {
      return respond({ ok: false, code: 'not_found' });
    }
    const d = await deps.prisma.clanEventDiscord.findUnique({ where: { eventId: id }, select: { channelId: true } });
    if (d) {
      const refused = await checkDiscordTarget(deps, d.channelId, parsed.value.roleIds);
      if (refused) return refused;
    }
  }
  return respond(
    await updateEvent(deps.prisma, actorOf(g.ctx, g.ip), id, expectedVersion, parsed.value, now, {
      perms: g.ctx.permissions,
      guildId: deps.config.guildId,
    }),
  );
}

/** POST /api/events/{id}/cancel */
export async function handleCancelEvent(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [],
    anyOf: MANAGE_ANY,
    mutate: true,
    userLimit: { name: 'events-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, cancelSchema, 1024);
  if (!body.ok) return body.response;
  return respond(
    await cancelEvent(deps.prisma, actorOf(g.ctx, g.ip), id, body.data.expectedVersion, deps.now(), {
      perms: g.ctx.permissions,
      guildId: deps.config.guildId,
    }),
  );
}

/** POST /api/events/{id}/attendance — présences réelles, après le début. */
export async function handleAttendance(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [],
    anyOf: MANAGE_ANY,
    mutate: true,
    userLimit: { name: 'events-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, attendanceSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const r = await markAttendance(deps.prisma, actorOf(g.ctx, g.ip), id, body.data.entries, deps.now(), g.ctx.permissions);
  if (r.ok) return jsonResponse({ updated: r.updated });
  switch (r.code) {
    case 'not_found':
      return apiError(404, 'operation_introuvable', 'Cette opération est introuvable ou vous ne pouvez pas la gérer.');
    case 'forbidden':
      return apiError(403, 'permission_insuffisante', 'Vous ne pouvez pas gérer cette opération.');
    case 'cancelled':
      return apiError(409, 'operation_annulee', 'Cette opération est annulée.');
    case 'not_started':
      return apiError(409, 'operation_pas_commencee', 'Les présences se marquent après le début de l’opération.');
  }
}

/** GET /api/admin/events — réglages (salon, rappels par défaut) et salons disponibles. */
export async function handleGetEventSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['events.manage'], userLimit: { name: 'events-settings', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const loaded = await loadContextOr503(deps);
  return jsonResponse({
    ...(await getEventSettings(deps.prisma)),
    offsets: REMINDER_OFFSETS,
    available: loaded.ok,
    discord: discordLinkState(loaded, loaded.ok ? loaded.ctx.channels.length : 0),
    channels: loaded.ok ? describeChannels(loaded.ctx) : [],
  });
}

/** PUT /api/admin/events — choisit le salon (le bot doit pouvoir y écrire) et les rappels proposés par défaut. */
export async function handlePutEventSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['events.manage'],
    mutate: true,
    userLimit: { name: 'events-settings-write', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsSchema, 2048);
  if (!body.ok) return body.response;
  const { channelId, reminderOffsets } = body.data;
  if (reminderOffsets && !reminderOffsets.every((n) => (REMINDER_OFFSETS as readonly number[]).includes(n)))
    return validationError([{ field: 'reminderOffsets', message: 'Délai de rappel non autorisé.' }]);
  if (channelId) {
    const refused = await checkDiscordTarget(deps, channelId, []);
    if (refused) return refused;
  }
  await setEventSettings(deps.prisma, actorOf(g.ctx, g.ip), { channelId, reminderOffsets }, deps.now());
  return jsonResponse(await getEventSettings(deps.prisma));
}

export { toParisLocal };

/** Utilisé par le parcours guidé du COMMAND CENTER (même contrôle de saisie et même vérification du salon que la création classique). */
export { parseFields as parseEventFields, checkDiscordTarget, fields as eventFields };
export { getEventSettings };
