import 'server-only';
import {
  REMINDER_LABELS,
  REMINDER_OFFSETS,
  announceDeparture,
  cancelDeparture,
  discordMessageLink,
  getDeparture,
  checkDeparturePublish,
  describeChannels,
  getNextDeparture,
  getWipeSettings,
  listDepartureHistory,
  parseParisLocal,
  planDeparture,
  setWipeSettings,
  updateDeparture,
  validateWipeOffsets,
  type DepartureInput,
  type DepartureResult,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { discordLinkState, loadContextOr503 } from './announcement-discord';
import { readJson, validationError } from './http';

/**
 * Planification du départ collectif (page `/admin/depart-collectif`). Droit unique : `departures.plan` (sensible : fraîcheur 10 s,
 * vérification en direct pour les mutations). Rien ici ne lance de Wipe ni ne touche aux finances, aux sessions ou aux rôles.
 */
const ID = /^[a-z0-9]{20,32}$/;
const snowflake = z.string().regex(/^\d{17,20}$/);
const REQUIRED = ['departures.plan'] as const;
const LIMIT = { name: 'departures-write', limit: 20, windowMs: 60_000 } as const;
const region = z.enum(['EU', 'NA']);

const planSchema = z
  .object({
    startsAtLocal: z.string().max(16),
    serverName: z.string().max(400).nullable().optional(),
    region: region.optional(),
    message: z.string().max(2000).optional(),
    mentionRoleId: snowflake.nullable().optional(),
  })
  .strict();
const updateSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    startsAtLocal: z.string().max(16).optional(),
    serverName: z.string().max(400).nullable().optional(),
    region: region.optional(),
    message: z.string().max(2000).optional(),
    mentionRoleId: snowflake.nullable().optional(),
  })
  .strict();
const cancelSchema = z.object({ expectedVersion: z.number().int().min(1) }).strict();
const announceSchema = z
  .object({ expectedVersion: z.number().int().min(1), channelId: snowflake.optional(), confirm: z.boolean() })
  .strict();
const settingsSchema = z
  .object({ channelId: snowflake.nullable().optional(), reminderOffsets: z.array(z.number().int()).max(6).optional() })
  .strict();

const actorOf = (ctx: AuthContext, ip: string) => ({ discordId: ctx.user.discordId, username: ctx.user.username, ip });
const ctxOf = (g: AuthContext, deps: Deps, channelId: string | null) => ({
  perms: g.permissions,
  guildId: deps.config.guildId,
  discordChannelId: channelId,
});

const MESSAGES: Record<string, [number, string, string]> = {
  forbidden: [403, 'permission_insuffisante', 'Vous n’avez pas le droit de planifier le départ collectif.'],
  duplicate: [
    409,
    'depart_deja_planifie',
    'Un départ collectif est déjà planifié : modifiez-le ou annulez-le avant d’en planifier un autre.',
  ],
  not_found: [404, 'depart_introuvable', 'Ce départ est introuvable.'],
  started: [409, 'depart_commence', 'Ce départ a déjà commencé : il ne peut plus être modifié.'],
  cancelled: [409, 'depart_annule', 'Ce départ est annulé.'],
  organizer_unknown: [422, 'donnees_invalides', 'Organisateur introuvable.'],
};

function respond(r: DepartureResult, status = 200): Response {
  if (r.ok) return jsonResponse({ departure: r.departure }, status);
  if (r.code === 'invalid') return validationError(r.issues ?? []);
  if (r.code === 'conflict')
    return jsonResponse(
      { erreur: 'conflit_version', message: 'Ce départ a été modifié entre-temps. Rechargez-le avant de réessayer.', current: r.current },
      409,
    );
  const [s, code, message] = MESSAGES[r.code] ?? [400, 'requete_invalide', 'Requête invalide.'];
  return apiError(s, code, message);
}

function parseWhen(local: string | undefined): { ok: true; date: Date | undefined } | { ok: false; response: Response } {
  if (local === undefined) return { ok: true, date: undefined };
  const p = parseParisLocal(local);
  return p.ok ? { ok: true, date: p.date } : { ok: false, response: validationError([{ field: 'startsAt', message: p.message }]) };
}

async function publishRefusal(deps: Deps, channelId: string | null, roleId: string | null): Promise<Response | null> {
  if (!channelId) return null;
  const c = await checkDeparturePublish(deps.discord, deps.config.guildId, channelId, roleId);
  return c.ok ? null : apiError(c.code === 'unavailable' ? 503 : 409, 'publication_discord_refusee', c.message);
}

/** GET /api/departures — prochain départ, historique, réglages et salons disponibles. */
export async function handleGetDepartures(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: REQUIRED, userLimit: { name: 'departures-read', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const now = deps.now();
  const loaded = await loadContextOr503(deps);
  return jsonResponse({
    next: await getNextDeparture(deps.prisma, now),
    history: await listDepartureHistory(deps.prisma, now, 30),
    settings: await getWipeSettings(deps.prisma),
    guildId: deps.config.guildId,
    offsets: REMINDER_OFFSETS.map((o) => ({ value: o, label: REMINDER_LABELS[o] })),
    available: loaded.ok,
    discord: discordLinkState(loaded, loaded.ok ? loaded.ctx.channels.length : 0),
    channels: loaded.ok ? describeChannels(loaded.ctx) : [],
  });
}

/** POST /api/departures — planifie le prochain départ. */
export async function handlePlanDeparture(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: REQUIRED, mutate: true, userLimit: LIMIT });
  if (!g.ok) return g.response;
  const body = await readJson(req, planSchema, 8 * 1024);
  if (!body.ok) return body.response;
  const when = parseWhen(body.data.startsAtLocal);
  if (!when.ok) return when.response;
  const settings = await getWipeSettings(deps.prisma);
  const refused = await publishRefusal(deps, settings.channelId, body.data.mentionRoleId ?? null);
  if (refused) return refused;
  const input: DepartureInput = {
    startsAt: when.date ?? new Date(NaN),
    serverName: body.data.serverName ?? null,
    region: body.data.region ?? 'EU',
    message: body.data.message ?? '',
    mentionRoleId: body.data.mentionRoleId ?? null,
  };
  return respond(await planDeparture(deps.prisma, actorOf(g.ctx, g.ip), input, deps.now(), ctxOf(g.ctx, deps, settings.channelId)), 201);
}

/** PATCH /api/departures/{id} — date, heure, serveur, région, message. Le message Discord existant est mis à jour. */
export async function handleUpdateDeparture(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: REQUIRED, mutate: true, userLimit: LIMIT });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, updateSchema, 8 * 1024);
  if (!body.ok) return body.response;
  const { expectedVersion, startsAtLocal, ...rest } = body.data;
  const when = parseWhen(startsAtLocal);
  if (!when.ok) return when.response;
  const patch: Partial<DepartureInput> = {};
  if (when.date) patch.startsAt = when.date;
  if (rest.serverName !== undefined) patch.serverName = rest.serverName;
  if (rest.region !== undefined) patch.region = rest.region;
  if (rest.message !== undefined) patch.message = rest.message;
  if (rest.mentionRoleId !== undefined) patch.mentionRoleId = rest.mentionRoleId;
  if (rest.mentionRoleId) {
    // Le rôle à notifier est recontrôlé (existe, mentionnable) à chaque modification, comme à la planification.
    const refused = await publishRefusal(deps, (await getWipeSettings(deps.prisma)).channelId, rest.mentionRoleId);
    if (refused) return refused;
  }
  return respond(
    await updateDeparture(deps.prisma, actorOf(g.ctx, g.ip), id, expectedVersion, patch, deps.now(), ctxOf(g.ctx, deps, null)),
  );
}

/** POST /api/departures/{id}/cancel */
export async function handleCancelDeparture(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: REQUIRED, mutate: true, userLimit: LIMIT });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, cancelSchema, 1024);
  if (!body.ok) return body.response;
  return respond(
    await cancelDeparture(deps.prisma, actorOf(g.ctx, g.ip), id, body.data.expectedVersion, deps.now(), ctxOf(g.ctx, deps, null)),
  );
}

const ANNOUNCE_ERRORS: Record<string, [number, string, string]> = {
  forbidden: [403, 'permission_insuffisante', 'Vous n’avez pas le droit de publier le départ collectif.'],
  not_found: [404, 'depart_introuvable', 'Ce départ est introuvable.'],
  cancelled: [409, 'depart_annule', 'Ce départ est annulé.'],
  started: [409, 'depart_commence', 'Ce départ a déjà commencé : il ne peut plus être publié.'],
  invalid_channel: [422, 'donnees_invalides', 'Salon invalide.'],
  channel_conflict: [409, 'deja_publie', 'Le départ est déjà publié dans un autre salon : il n’est jamais republié (pas de doublon).'],
  conflict: [409, 'conflit_version', 'Ce départ a été modifié entre-temps. Rechargez-le avant de publier.'],
};

/**
 * POST /api/departures/{id}/announce — aperçu (`confirm: false`, aucune écriture) puis publication (`confirm: true`) d'un départ DÉJÀ créé :
 * ni annulation ni perte d'inscriptions. Relance aussi une publication en erreur. Jamais de second message pour un départ déjà publié.
 */
export async function handleAnnounceDeparture(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: REQUIRED, mutate: true, userLimit: LIMIT });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, announceSchema, 2048);
  if (!body.ok) return body.response;
  const now = deps.now();
  const dep = await getDeparture(deps.prisma, id, now);
  if (dep?.status !== 'SCHEDULED') return apiError(404, 'depart_introuvable', 'Ce départ est introuvable ou n’est plus planifié.');
  if (dep.version !== body.data.expectedVersion)
    return jsonResponse({ erreur: 'conflit_version', message: ANNOUNCE_ERRORS.conflict![2], current: dep }, 409);
  const channelId = body.data.channelId ?? dep.publication.channelId ?? (await getWipeSettings(deps.prisma)).channelId;
  if (!channelId) return validationError([{ field: 'channelId', message: 'Choisissez un salon de publication.' }]);
  // Le rôle n'est notifié qu'à la première publication : inutile de le recontrôler si le message existe déjà.
  const refused = await publishRefusal(deps, channelId, dep.publication.messageId ? null : dep.mentionRoleId);
  if (refused) return refused;
  if (!body.data.confirm)
    return jsonResponse({
      preview: {
        departure: dep,
        channelId,
        willMention: Boolean(dep.mentionRoleId) && !dep.publication.messageId,
        alreadyPublished: dep.publication.state === 'PUBLISHED',
        link: discordMessageLink(deps.config.guildId, dep.publication.channelId, dep.publication.messageId),
      },
    });
  const r = await announceDeparture(deps.prisma, actorOf(g.ctx, g.ip), id, { channelId, expectedVersion: body.data.expectedVersion }, now, {
    perms: g.ctx.permissions,
  });
  if (!r.ok) {
    const [s, code, message] = ANNOUNCE_ERRORS[r.code] ?? [400, 'requete_invalide', 'Requête invalide.'];
    return apiError(s, code, message);
  }
  return jsonResponse(
    {
      action: r.action,
      publication: r.publication,
      link: discordMessageLink(deps.config.guildId, r.publication.channelId, r.publication.messageId),
    },
    r.action === 'queued' || r.action === 'retried' ? 202 : 200,
  );
}

/** PUT /api/departures/settings — salon de publication et délais de rappel. */
export async function handlePutDepartureSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: REQUIRED,
    mutate: true,
    userLimit: { name: 'departures-settings', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsSchema, 2048);
  if (!body.ok) return body.response;
  const { channelId } = body.data;
  let offsets: number[] | undefined;
  if (body.data.reminderOffsets) {
    const v = validateWipeOffsets(body.data.reminderOffsets);
    if (!v) return validationError([{ field: 'reminderOffsets', message: 'Délai de rappel non autorisé.' }]);
    offsets = v;
  }
  const refused = await publishRefusal(deps, channelId ?? null, null);
  if (refused) return refused;
  await setWipeSettings(deps.prisma, actorOf(g.ctx, g.ip), { channelId, reminderOffsets: offsets }, deps.now());
  return jsonResponse(await getWipeSettings(deps.prisma));
}
