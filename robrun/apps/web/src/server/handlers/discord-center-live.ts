import 'server-only';
import {
  createStreamAuthorizer,
  gatewayLive,
  getCenterPrefs,
  latestCenterEventId,
  markRead,
  mentionInbox,
  pollCenterEvents,
  setCenterFavorite,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';
import { BASE, READ, actorOf, centerDeps, idOk } from './discord-center';

/**
 * DISCORD CONTROL CENTER — temps réel et préférences (phase 13.7.4).
 * Le flux SSE ne transporte QUE des identifiants (type, salon, message) : le client recharge le message par la route REST habituelle,
 * qui revérifie tous les droits. Chaque diffusion est autorisée salon par salon ; session et droits sont revérifiés en direct toutes
 * les 20 s ; un flux dure 4 minutes au plus (le client se reconnecte avec `Last-Event-ID`, aucun événement n'est perdu dans la rétention).
 */
export interface StreamOptions {
  tickMs: number;
  recheckMs: number;
  maxMs: number;
  keepAliveMs: number;
  maxPerUser: number;
}
export const STREAM_DEFAULTS: StreamOptions = { tickMs: 1_000, recheckMs: 20_000, maxMs: 240_000, keepAliveMs: 15_000, maxPerUser: 3 };
const open = new Map<string, number>();

export async function handleCenterStream(deps: Deps, req: Request, opts: Partial<typeof STREAM_DEFAULTS> = {}): Promise<Response> {
  const o = { ...STREAM_DEFAULTS, ...opts };
  const g = await guardApi(deps, req, { required: READ, fresh: true, userLimit: { name: 'discord-stream', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const actor = actorOf(g);
  if ((open.get(actor.userId) ?? 0) >= o.maxPerUser)
    return apiError(429, 'trop_de_flux', 'Trop de flux temps réel ouverts : fermez un onglet.');
  open.set(actor.userId, (open.get(actor.userId) ?? 0) + 1);

  const prisma = deps.prisma;
  const authz = createStreamAuthorizer(centerDeps(deps), actor);
  const lastEventId = req.headers.get('last-event-id') ?? new URL(req.url).searchParams.get('after') ?? '';
  let cursor = /^\d{1,18}$/.test(lastEventId) ? BigInt(lastEventId) : await latestCenterEventId(prisma);
  const enc = new TextEncoder();
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const isClosed = (): boolean => closed;
  const release = (): void => {
    if (closed) return;
    closed = true;
    if (timer) clearTimeout(timer);
    const n = (open.get(actor.userId) ?? 1) - 1;
    if (n <= 0) open.delete(actor.userId);
    else open.set(actor.userId, n);
  };

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string): void => {
        if (!closed) controller.enqueue(enc.encode(chunk));
      };
      const finish = (event?: string): void => {
        if (event) send(`event: ${event}\ndata: {}\n\n`);
        release();
        try {
          controller.close();
        } catch {
          /* déjà fermé */
        }
      };
      const startedAt = Date.now();
      let lastRecheck = startedAt;
      let lastKeepAlive = 0;
      send(`retry: 3000\n`);
      req.signal.addEventListener('abort', () => finish());

      const tick = async (): Promise<void> => {
        if (closed) return;
        try {
          const now = Date.now();
          if (now - startedAt >= o.maxMs) return finish('bye');
          if (now - lastRecheck >= o.recheckMs) {
            lastRecheck = now;
            const again = await guardApi(deps, req, { required: READ, fresh: true });
            if (!again.ok) return finish('revoked');
          }
          const r = await pollCenterEvents(prisma, authz, cursor);
          cursor = r.cursor;
          if (r.resync) send(`event: resync\ndata: {}\n\n`);
          for (const e of r.events) send(`id: ${e.id}\nevent: center\ndata: ${JSON.stringify(e)}\n\n`);
          if (now - lastKeepAlive >= o.keepAliveMs) {
            lastKeepAlive = now;
            const live = await gatewayLive(prisma, deps.now());
            send(`id: ${cursor}\nevent: state\ndata: ${JSON.stringify({ live })}\n\n`);
          }
        } catch {
          return finish('error');
        }
        if (!isClosed()) timer = setTimeout(() => void tick(), o.tickMs);
      };
      void tick();
    },
    cancel() {
      release();
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}

/** GET — favoris et lecture de l'administrateur connecté. */
export async function handleCenterPrefsGet(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: BASE });
  if (!g.ok) return g.response;
  return jsonResponse(await getCenterPrefs(deps.prisma, g.ctx.user.id));
}

const prefsBody = z.discriminatedUnion('op', [
  z.object({ op: z.literal('favorite'), channelId: z.string().regex(/^\d{17,20}$/), on: z.boolean() }),
  z.object({ op: z.literal('read'), channelId: z.string().regex(/^\d{17,20}$/), messageId: z.string().regex(/^\d{17,20}$/) }),
]);

/** PUT — ajoute/retire un favori ou marque un salon comme lu (par administrateur ; jamais pour un salon inaccessible). */
export async function handleCenterPrefsPut(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: READ, mutate: true, userLimit: { name: 'discord-prefs', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const body = await readJson(req, prefsBody, 1_000);
  if (!body.ok) return body.response;
  const authz = createStreamAuthorizer(centerDeps(deps), actorOf(g), 0);
  if (!idOk(body.data.channelId) || !(await authz.canRead(body.data.channelId)))
    return apiError(404, 'salon_introuvable', 'Salon introuvable.');
  const r =
    body.data.op === 'favorite'
      ? await setCenterFavorite(deps.prisma, g.ctx.user.id, body.data.channelId, body.data.on)
      : await markRead(deps.prisma, g.ctx.user.id, body.data.channelId, body.data.messageId);
  return r ? jsonResponse(r) : apiError(422, 'requete_invalide', 'Préférence refusée (50 favoris au plus).');
}

/** GET — boîte de réception des mentions d'El Zobbot (identifiants ; le client charge chaque message par la route REST). */
export async function handleCenterInbox(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: READ, fresh: true, userLimit: { name: 'discord-inbox', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const authz = createStreamAuthorizer(centerDeps(deps), actorOf(g), 0);
  return jsonResponse({ items: await mentionInbox(deps.prisma, authz) });
}
