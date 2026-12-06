import 'server-only';
import {
  ANNOUNCEMENT_STATUSES,
  IMPORTANCES,
  createAnnouncement,
  listManagedAnnouncements,
  listVisibleAnnouncements,
  setAnnouncementArchived,
  updateAnnouncement,
  validateAnnouncementInput,
  type AnnouncementInput,
  type AnnouncementResult,
  type PermissionKey,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { parseQuery, readJson, validationError } from './http';

const MAX_BODY = 16 * 1024;
const MANAGE_ANY = ['announcements.create', 'announcements.update', 'announcements.archive'] as const satisfies readonly PermissionKey[];
const ID = /^[a-z0-9]{20,32}$/;

const date = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const roleIds = z.array(z.string().regex(/^\d{17,20}$/)).max(25);

const createSchema = z
  .object({
    title: z.string().max(400),
    content: z.string().max(20_000),
    importance: z.enum(IMPORTANCES),
    pinned: z.boolean().optional(),
    publishAt: date.nullable().optional(),
    expiresAt: date.nullable().optional(),
    roleIds: roleIds.optional(),
  })
  .strict();

const updateSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    title: z.string().max(400).optional(),
    content: z.string().max(20_000).optional(),
    importance: z.enum(IMPORTANCES).optional(),
    pinned: z.boolean().optional(),
    publishAt: date.nullable().optional(),
    expiresAt: date.nullable().optional(),
    roleIds: roleIds.optional(),
  })
  .strict();

const archiveSchema = z.object({ expectedVersion: z.number().int().min(1), archived: z.boolean() }).strict();

const manageQuery = z
  .object({
    status: z.enum(ANNOUNCEMENT_STATUSES).default('active'),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

const actorOf = (ctx: AuthContext, ip: string) => ({ discordId: ctx.user.discordId, username: ctx.user.username, ip });

function respond(result: AnnouncementResult, status = 200): Response {
  if (result.ok) return jsonResponse({ announcement: result.announcement }, status);
  switch (result.code) {
    case 'not_found':
      return apiError(404, 'annonce_introuvable', 'Cette annonce est introuvable.');
    case 'archived':
      return apiError(409, 'annonce_archivee', 'Cette annonce est archivée : restaurez-la avant de la modifier.');
    case 'conflict':
      return jsonResponse(
        {
          erreur: 'conflit_version',
          message: 'Cette annonce a été modifiée entre-temps. Rechargez-la avant de réessayer.',
          current: result.current,
        },
        409,
      );
    case 'invalid':
      return validationError(result.issues);
  }
}

/** GET /api/announcements — UNIQUEMENT les annonces visibles pour les rôles ACTUELS du lecteur (calculés côté serveur). */
export async function handleListAnnouncements(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['announcements.view'], userLimit: { name: 'ann-list', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const announcements = await listVisibleAnnouncements(deps.prisma, { roleIds: g.ctx.roleIds, now: deps.now(), limit: 50 });
  return jsonResponse({ announcements });
}

/** GET /api/announcements/manage — vue de gestion (toutes les annonces) : réservée aux détenteurs d'un droit de gestion. */
export async function handleListManaged(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: [], anyOf: MANAGE_ANY, userLimit: { name: 'ann-manage', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = parseQuery(req, manageQuery);
  if (!q.ok) return q.response;
  return jsonResponse({
    ...(await listManagedAnnouncements(deps.prisma, { ...q.data, now: deps.now() })),
    can: {
      create: g.ctx.permissions.has('announcements.create'),
      update: g.ctx.permissions.has('announcements.update'),
      archive: g.ctx.permissions.has('announcements.archive'),
    },
  });
}

/** POST /api/announcements/manage — crée l'annonce DANS LE SITE uniquement (aucun envoi vers Discord). */
export async function handleCreateAnnouncement(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['announcements.create'],
    mutate: true,
    userLimit: { name: 'ann-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, createSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const now = deps.now();
  const checked = validateAnnouncementInput(body.data, now, { partial: false });
  if (!checked.ok) return validationError(checked.issues);
  const v = checked.value;
  const input: AnnouncementInput = {
    title: v.title!,
    content: v.content!,
    importance: v.importance!,
    pinned: v.pinned ?? false,
    publishAt: v.publishAt ?? null,
    expiresAt: v.expiresAt ?? null,
    roleIds: v.roleIds ?? [],
  };
  return respond(await createAnnouncement(deps.prisma, actorOf(g.ctx, g.ip), input, now), 201);
}

/** PATCH /api/announcements/manage/{id} */
export async function handleUpdateAnnouncement(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['announcements.update'],
    mutate: true,
    userLimit: { name: 'ann-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', "Identifiant d'annonce invalide.");
  const body = await readJson(req, updateSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const { expectedVersion, ...patch } = body.data;
  if (Object.keys(patch).length === 0) return apiError(400, 'requete_invalide', 'Aucune modification demandée.');
  const now = deps.now();
  const checked = validateAnnouncementInput(patch, now, { partial: true });
  if (!checked.ok) return validationError(checked.issues);
  return respond(await updateAnnouncement(deps.prisma, actorOf(g.ctx, g.ip), id, expectedVersion, checked.value, now));
}

/** POST /api/announcements/manage/{id}/archive — archive ou restaure (jamais de suppression). */
export async function handleArchiveAnnouncement(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['announcements.archive'],
    mutate: true,
    userLimit: { name: 'ann-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', "Identifiant d'annonce invalide.");
  const body = await readJson(req, archiveSchema, 1024);
  if (!body.ok) return body.response;
  return respond(
    await setAnnouncementArchived(deps.prisma, actorOf(g.ctx, g.ip), id, body.data.expectedVersion, body.data.archived, deps.now()),
  );
}
