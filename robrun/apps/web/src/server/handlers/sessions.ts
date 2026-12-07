import 'server-only';
import {
  MAX_COMPARED_SESSIONS,
  approveWipe,
  compareSessions,
  getPendingWipe,
  getSessionDetail,
  getActiveSession,
  listSessions,
  listWipeRequests,
  previewWipe,
  requestWipe,
  resolveWipeWithout,
  type WipeActor,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { readJson, validationError } from './http';

const MAX_BODY = 4 * 1024;
const ID = /^[A-Za-z0-9_-]{3,40}$/;

/** Acteur d'un Wipe : `isPrincipalAdmin` vient de la liste d'environnement (membre du serveur), jamais d'un champ de requête. */
const actorOf = (ctx: AuthContext, ip: string): WipeActor => ({
  discordId: ctx.user.discordId,
  username: ctx.user.username,
  ip,
  isPrincipalAdmin: ctx.isOwner,
});

const notPrincipal = () => apiError(403, 'acces_refuse', 'Seuls les administrateurs principaux peuvent effectuer un Wipe.');

/** GET /api/sessions — sessions de jeu (active et archives) avec leurs chiffres (sessions.view). */
export async function handleListSessions(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['sessions.view'], userLimit: { name: 'sessions-read', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({ sessions: await listSessions(deps.prisma) });
}

/** GET /api/sessions/:id — détail d'une session (archive en lecture seule). */
export async function handleGetSession(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['sessions.view'], userLimit: { name: 'sessions-read', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(404, 'session_introuvable', 'Cette session est introuvable.');
  const s = await getSessionDetail(deps.prisma, id);
  if (!s) return apiError(404, 'session_introuvable', 'Cette session est introuvable.');
  return jsonResponse({ session: s });
}

/** GET /api/sessions/compare?ids=a,b,c — comparaison des performances (2 à 6 sessions). */
export async function handleCompareSessions(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['sessions.view'], userLimit: { name: 'sessions-read', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const raw = new URL(req.url).searchParams.get('ids') ?? '';
  const ids = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length < 2 || ids.length > MAX_COMPARED_SESSIONS || ids.some((i) => !ID.test(i)))
    return validationError([{ field: 'ids', message: `Choisissez entre 2 et ${MAX_COMPARED_SESSIONS} sessions à comparer.` }]);
  return jsonResponse({ sessions: await compareSessions(deps.prisma, ids) });
}

/** GET /api/admin/wipe — aperçu des conséquences, demande en attente et historique (administrateurs principaux). */
export async function handleGetWipe(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['sessions.view'], userLimit: { name: 'wipe-read', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!g.ctx.isOwner) return notPrincipal();
  const now = deps.now();
  const [preview, pending, history] = await Promise.all([
    previewWipe(deps.prisma),
    getPendingWipe(deps.prisma, now),
    listWipeRequests(deps.prisma),
  ]);
  return jsonResponse({ preview, pending, history, viewerId: g.ctx.user.discordId });
}

const requestSchema = z.object({
  reason: z.string().max(1000),
  newName: z.string().max(200),
  newServerName: z.string().max(200),
  newServerId: z.string().max(200).optional(),
  confirmation: z.string().max(20),
  fingerprint: z.string().max(100),
});

const messages = {
  confirmation: 'Tapez exactement WIPE pour confirmer.',
  no_session: 'Aucune session de jeu active.',
  pending_exists: 'Une demande de Wipe est déjà en attente de validation.',
  preview_changed: 'Les chiffres ont changé depuis l’aperçu : relisez-le puis recommencez.',
} as const;

/** POST /api/admin/wipe — propose un Wipe (administrateur principal n°1). Rien n'est modifié tant qu'un second administrateur ne valide pas. */
export async function handleRequestWipe(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['sessions.view'],
    mutate: true,
    userLimit: { name: 'wipe-request', limit: 5, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!g.ctx.isOwner) return notPrincipal();
  const body = await readJson(req, requestSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const r = await requestWipe(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    terms: body.data,
    confirmation: body.data.confirmation,
    fingerprint: body.data.fingerprint,
    now: deps.now(),
  });
  if (r.ok) return jsonResponse({ request: r.request }, 201);
  if (r.code === 'invalid') return validationError(r.issues);
  if (r.code === 'forbidden') return notPrincipal();
  const status = r.code === 'confirmation' ? 422 : 409;
  const res = apiError(
    status,
    r.code === 'confirmation' ? 'confirmation_requise' : r.code === 'preview_changed' ? 'apercu_obsolete' : r.code,
    messages[r.code],
  );
  return res;
}

const actionSchema = z.object({
  action: z.enum(['approve', 'refuse', 'cancel']),
  confirmation: z.string().max(20).optional(),
  fingerprint: z.string().max(100).optional(),
  note: z.string().max(300).optional(),
});

const resolveMessages = {
  not_found: [404, 'demande_introuvable', 'Cette demande de Wipe est introuvable.'],
  not_pending: [409, 'demande_resolue', 'Cette demande a déjà été traitée.'],
  expired: [409, 'demande_expiree', 'Cette demande a expiré : une nouvelle proposition est nécessaire.'],
  same_admin: [409, 'second_administrateur_requis', 'Un second administrateur principal, différent du demandeur, doit valider.'],
  stale_session: [409, 'session_obsolete', 'La session visée n’est plus la session active.'],
  confirmation: [422, 'confirmation_requise', 'Tapez exactement WIPE pour confirmer.'],
  preview_changed: [409, 'apercu_obsolete', 'Les chiffres ont changé depuis l’aperçu : relisez-le puis recommencez.'],
  no_session: [409, 'aucune_session', 'Aucune session de jeu active.'],
  forbidden: [403, 'acces_refuse', 'Seuls les administrateurs principaux peuvent effectuer un Wipe.'],
} as const;

/** POST /api/admin/wipe/:id — valide (second administrateur), refuse ou annule une demande de Wipe. */
export async function handleResolveWipe(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['sessions.view'],
    mutate: true,
    userLimit: { name: 'wipe-resolve', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!g.ctx.isOwner) return notPrincipal();
  if (!ID.test(id)) return apiError(404, 'demande_introuvable', 'Cette demande de Wipe est introuvable.');
  const body = await readJson(req, actionSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const actor = actorOf(g.ctx, g.ip);
  const now = deps.now();
  const r =
    body.data.action === 'approve'
      ? await approveWipe(deps.prisma, {
          actor,
          requestId: id,
          confirmation: body.data.confirmation,
          fingerprint: body.data.fingerprint,
          now,
        })
      : await resolveWipeWithout(deps.prisma, {
          actor,
          requestId: id,
          outcome: body.data.action === 'refuse' ? 'REFUSED' : 'CANCELLED',
          note: body.data.note,
          now,
        });
  if (r.ok) return jsonResponse({ request: r.request, newSession: 'newSession' in r ? r.newSession : undefined });
  const [status, code, message] = resolveMessages[r.code];
  return apiError(status, code, message);
}

/** Session active, résumée pour le tableau de bord (nom et serveur seulement : aucun chiffre). */
export const activeSessionBrief = getActiveSession;
