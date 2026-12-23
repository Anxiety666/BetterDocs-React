import 'server-only';
import { notifications as nt } from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

/**
 * Centre de notifications du site (phase 13.7). AUCUNE permission nouvelle : `dashboard.view` (tout membre connecté qui voit le site).
 * L'identifiant du membre vient TOUJOURS de la session ; on ne lit, ne marque et ne supprime que SES notifications.
 */
const OWN = ['dashboard.view'] as const;
const read = { name: 'notif-read', limit: 240, windowMs: 60_000 } as const;
const write = { name: 'notif-write', limit: 60, windowMs: 60_000 } as const;
const ID = /^[A-Za-z0-9_-]{8,40}$/;

async function run<T>(f: () => Promise<T>): Promise<Response> {
  try {
    return jsonResponse(await f());
  } catch (e) {
    if (e instanceof nt.NotificationError) return apiError(e.code === 'not_found' ? 404 : 422, e.code, e.message);
    throw e;
  }
}

/** GET — liste (filtres : `categorie`, `nonlues=1`, `curseur`, `limite`). */
export async function handleNotificationsList(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, userLimit: read });
  if (!g.ok) return g.response;
  const q = new URL(req.url).searchParams;
  const cat = q.get('categorie');
  if (cat && !nt.isCategory(cat)) return apiError(422, 'invalid', 'Catégorie inconnue.');
  const cursor = q.get('curseur');
  if (cursor && !ID.test(cursor)) return apiError(422, 'invalid', 'Curseur invalide.');
  const limit = Number(q.get('limite') ?? 20);
  return run(() =>
    nt.listNotifications(deps.prisma, g.ctx.user.id, {
      ...(cat ? { category: cat as nt.NotificationCategory } : {}),
      unreadOnly: q.get('nonlues') === '1',
      limit: Number.isFinite(limit) ? limit : 20,
      cursor,
    }),
  );
}

/** GET — compteur léger pour le badge de la navigation. */
export async function handleNotificationsCount(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, userLimit: read });
  if (!g.ok) return g.response;
  return run(async () => ({ unread: await nt.unreadCount(deps.prisma, g.ctx.user.id) }));
}

const readSchema = z
  .object({ id: z.string().regex(ID).optional(), all: z.literal(true).optional(), category: z.enum(nt.NOTIFICATION_CATEGORIES).optional() })
  .strict()
  .refine((v) => (v.id ? !v.all && !v.category : v.all === true), 'Indiquez soit « id », soit « all ».');

/** POST — marque une notification (`id`) ou toutes (`all`, éventuellement d'une catégorie) comme lues. */
export async function handleNotificationsRead(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, readSchema, 512);
  if (!body.ok) return body.response;
  const d = body.data;
  return run(async () => {
    if (d.id) {
      await nt.markRead(deps.prisma, g.ctx.user.id, d.id);
      return { marked: 1 };
    }
    return { marked: await nt.markAllRead(deps.prisma, g.ctx.user.id, d.category) };
  });
}

const deleteSchema = z.object({ id: z.string().regex(ID) }).strict();
/** POST — supprime une de SES notifications. */
export async function handleNotificationsDelete(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, deleteSchema, 256);
  if (!body.ok) return body.response;
  return run(async () => {
    await nt.removeNotification(deps.prisma, g.ctx.user.id, body.data.id);
    return { deleted: true };
  });
}

export async function handleNotificationPrefsGet(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, userLimit: read });
  if (!g.ok) return g.response;
  return run(() => nt.getPrefs(deps.prisma, g.ctx.user.id));
}

const prefsSchema = z
  .object({
    mutedCategories: z.array(z.enum(nt.NOTIFICATION_CATEGORIES)).max(6),
    quietStart: z.string().max(5).nullable(),
    quietEnd: z.string().max(5).nullable(),
  })
  .strict();
export async function handleNotificationPrefsSave(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, prefsSchema, 1024);
  if (!body.ok) return body.response;
  return run(() => nt.savePrefs(deps.prisma, g.ctx.user.id, body.data));
}
