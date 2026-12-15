import 'server-only';
import {
  PRIVACY_REQUEST_TYPES,
  acknowledgeRequest,
  approveErasure,
  cancelOwnRequest,
  changePrivacySettings,
  createPrivacyRequest,
  executeErasure,
  exportMemberData,
  getPrivacySettings,
  getRetentionStats,
  isAttestationConfigured,
  previewAllPurges,
  simulateChange,
  liftExclusion,
  listOwnRequests,
  listPrivacyLog,
  listRequests,
  resolvePendingSettings,
  resolveRequest,
  simulateErasure,
  type PrivacyActor,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { parseQuery, readJson } from './http';

const ID = /^[a-z0-9]{20,32}$/;
const actorOf = (g: { ctx: { user: { discordId: string; username: string } }; ip: string | null }): PrivacyActor => ({
  discordId: g.ctx.user.discordId,
  username: g.ctx.user.username,
  ip: g.ip,
});

const download = (data: unknown, name: string): Response =>
  new Response(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });

// --------------------------------------------------------------------------------------------- espace personnel (toute personne connectée)
// Aucune permission du catalogue n'est exigée : exercer ses droits ne dépend pas des rôles. L'identité est TOUJOURS celle de la session :
// aucun identifiant de membre n'est accepté (URL ou corps) — impossible d'accéder aux données d'un autre membre.

/** GET /api/privacy/export — export JSON des données de l'utilisateur authentifié (téléchargement). */
export async function handleOwnExport(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: [], userLimit: { name: 'privacy-export', limit: 5, windowMs: 3_600_000 } });
  if (!g.ok) return g.response;
  // Trace AVANT la lecture : sans trace écrite, aucune donnée n'est exportée.
  await deps.prisma.privacyLog.create({ data: { kind: 'export.generated', actor: g.ctx.user.discordId, details: { source: 'self' } } });
  const data = await exportMemberData(deps.prisma, g.ctx.user.discordId, deps.now());
  return download(data, `mes-donnees-${deps.now().toISOString().slice(0, 10)}.json`);
}

const createSchema = z.object({ type: z.enum(PRIVACY_REQUEST_TYPES), message: z.string().max(1000).nullable().optional() }).strict();

/** POST /api/privacy/requests — dépose une demande (rectification, effacement, limitation, opposition, accès, portabilité). */
export async function handleCreateRequest(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: [], mutate: true, userLimit: { name: 'privacy-request', limit: 5, windowMs: 600_000 } });
  if (!g.ok) return g.response;
  const body = await readJson(req, createSchema, 4 * 1024);
  if (!body.ok) return body.response;
  const r = await createPrivacyRequest(deps.prisma, actorOf(g), body.data, deps.now());
  if (!r.ok) return apiError(409, 'demande_deja_ouverte', r.message);
  return jsonResponse({ request: r.request }, 201);
}

/** GET /api/privacy/requests — suivi des demandes de l'utilisateur authentifié. */
export async function handleListOwnRequests(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: [], userLimit: { name: 'privacy-list', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({ requests: await listOwnRequests(deps.prisma, g.ctx.user.discordId, deps.now()) });
}

/** POST /api/privacy/requests/{id}/cancel — la personne annule sa propre demande (y compris pendant le délai de rétractation). */
export async function handleCancelOwnRequest(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: [], mutate: true, userLimit: { name: 'privacy-request', limit: 10, windowMs: 600_000 } });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const r = await cancelOwnRequest(deps.prisma, actorOf(g), id, deps.now());
  if (r.ok) return jsonResponse({ ok: true });
  return apiError(r.code === 'not_found' ? 404 : 409, 'annulation_impossible', r.message);
}

// ------------------------------------------------------------------------------------------------ administration (permission dédiée)

const ADMIN = ['admin.access', 'privacy.manage'] as const;

/** GET /api/admin/privacy/overview — demandes, statistiques de conservation, réglages, historique des traitements. */
export async function handleAdminOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ADMIN, userLimit: { name: 'privacy-admin', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const now = deps.now();
  const [requests, stats, settings, log, previews, attestation] = await Promise.all([
    listRequests(deps.prisma, now),
    getRetentionStats(deps.prisma, now),
    getPrivacySettings(deps.prisma),
    listPrivacyLog(deps.prisma, 100),
    previewAllPurges(deps.prisma),
    isAttestationConfigured(deps.prisma),
  ]);
  const proposed = settings.pendingChange ? await simulateChange(deps.prisma, settings, settings.pendingChange) : {};
  return jsonResponse({
    requests,
    stats,
    settings,
    log,
    previews,
    proposed,
    attestation: { database: attestation, site: deps.config.privacyAttestKey !== null },
    me: g.ctx.user.discordId,
  });
}

const statusQuery = z
  .object({ statut: z.enum(['OPEN', 'RECEIVED', 'IN_PROGRESS', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED']).optional() })
  .strict();

export async function handleAdminListRequests(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ADMIN, userLimit: { name: 'privacy-admin', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = parseQuery(req, statusQuery);
  if (!q.ok) return q.response;
  return jsonResponse({ requests: await listRequests(deps.prisma, deps.now(), { status: q.data.statut }) });
}

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('acknowledge') }).strict(),
  z.object({ action: z.literal('resolve'), note: z.string().min(1).max(1000) }).strict(),
  z.object({ action: z.literal('reject'), note: z.string().min(1).max(1000) }).strict(),
  z.object({ action: z.literal('approve'), justification: z.string().max(500).nullable().optional() }).strict(),
  z.object({ action: z.literal('execute'), scrubMentions: z.boolean(), confirm: z.literal(true) }).strict(),
  z.object({ action: z.literal('lift_exclusion'), confirm: z.literal(true) }).strict(),
]);

/** POST /api/admin/privacy/requests/{id} — traitement d'une demande (accusé, clôture, refus, validation, exécution d'un effacement). */
export async function handleAdminAction(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ADMIN,
    mutate: true,
    userLimit: { name: 'privacy-admin-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, actionSchema, 8 * 1024);
  if (!body.ok) return body.response;
  const b = body.data;
  const actor = actorOf(g);
  const now = deps.now();
  switch (b.action) {
    case 'acknowledge': {
      const r = await acknowledgeRequest(deps.prisma, actor, id, now);
      return r.ok ? jsonResponse({ ok: true }) : apiError(409, 'etat_invalide', r.message);
    }
    case 'resolve':
    case 'reject': {
      const r = await resolveRequest(
        deps.prisma,
        actor,
        id,
        { outcome: b.action === 'resolve' ? 'COMPLETED' : 'REJECTED', note: b.note },
        now,
      );
      return r.ok
        ? jsonResponse({ ok: true })
        : apiError(r.code === 'not_found' ? 404 : r.code === 'invalid' ? 422 : 409, 'traitement_impossible', r.message);
    }
    case 'approve': {
      const r = await approveErasure(deps.prisma, actor, id, { justification: b.justification ?? null }, now, deps.config.privacyAttestKey);
      if (!r.ok)
        return apiError(
          r.code === 'not_found' ? 404 : r.code === 'invalid' ? 422 : r.code === 'forbidden' ? 403 : 409,
          'validation_impossible',
          r.message,
        );
      return jsonResponse({ ok: true, status: r.status, approvals: r.approvals });
    }
    case 'execute': {
      const r = await executeErasure(deps.prisma, actor, id, { scrubMentions: b.scrubMentions });
      if (!r.ok) return apiError(r.code === 'not_found' ? 404 : r.code === 'not_ready' ? 409 : 500, 'execution_impossible', r.message);
      return jsonResponse({ ok: true, counts: r.counts });
    }
    case 'lift_exclusion': {
      const ex = await deps.prisma.privacyExclusion.findFirst({ where: { requestId: id }, select: { discordId: true } });
      if (!ex) return apiError(404, 'exclusion_introuvable', 'Aucune exclusion liée à cette demande.');
      await liftExclusion(deps.prisma, actor, ex.discordId);
      return jsonResponse({ ok: true });
    }
  }
}

/** GET /api/admin/privacy/requests/{id}/simulate — simulation d'effacement (lecture seule). */
export async function handleAdminSimulate(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: ADMIN, fresh: true, userLimit: { name: 'privacy-admin', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const r = await deps.prisma.privacyRequest.findUnique({ where: { id }, select: { type: true, subjectDiscordId: true, status: true } });
  if (r?.type !== 'ERASURE' || r.subjectDiscordId.startsWith('anon_'))
    return apiError(404, 'demande_introuvable', "Demande d'effacement introuvable.");
  await deps.prisma.privacyLog.create({ data: { kind: 'erasure.simulated', requestId: id, actor: g.ctx.user.discordId } });
  const simulation = await simulateErasure(deps.prisma, r.subjectDiscordId);
  return jsonResponse({ simulation: { ...simulation, subjectDiscordId: undefined } });
}

/** GET /api/admin/privacy/requests/{id}/export — export de la personne pour une demande d'accès ou de portabilité en cours. */
export async function handleAdminExport(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ADMIN,
    fresh: true,
    userLimit: { name: 'privacy-admin-export', limit: 10, windowMs: 3_600_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const r = await deps.prisma.privacyRequest.findUnique({ where: { id }, select: { type: true, status: true, subjectDiscordId: true } });
  if (!r || !['ACCESS', 'PORTABILITY'].includes(r.type) || !['RECEIVED', 'IN_PROGRESS'].includes(r.status))
    return apiError(404, 'demande_introuvable', "Demande d'accès ou de portabilité en cours introuvable.");
  await deps.prisma.privacyLog.create({
    data: { kind: 'export.generated', requestId: id, actor: g.ctx.user.discordId, details: { source: 'admin' } },
  });
  const data = await exportMemberData(deps.prisma, r.subjectDiscordId, deps.now());
  return download(data, `export-demande-${id}.json`);
}

const settingsSchema = z
  .object({
    ipRetentionDays: z.number().int().optional(),
    authRetentionDays: z.number().int().optional(),
    auditRetentionDays: z.number().int().optional(),
    announcementRetentionDays: z.number().int().optional(),
    formerMemberRetentionDays: z.number().int().optional(),
    coolingOffDays: z.number().int().optional(),
    purgeIpEnabled: z.boolean().optional(),
    purgeAuthEnabled: z.boolean().optional(),
    purgeAuditEnabled: z.boolean().optional(),
    purgeAnnouncementsEnabled: z.boolean().optional(),
    anonymizeFormerEnabled: z.boolean().optional(),
    auditExtensionReason: z.string().max(500).nullable().optional(),
  })
  .strict();

/** PUT /api/admin/privacy/settings — modifie les réglages (activation ou réduction de durée : proposition à confirmer par un autre administrateur). */
export async function handlePutSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ADMIN,
    mutate: true,
    userLimit: { name: 'privacy-settings', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsSchema, 4 * 1024);
  if (!body.ok) return body.response;
  const r = await changePrivacySettings(deps.prisma, actorOf(g), body.data, deps.now());
  if (!r.ok) return apiError(r.code === 'invalid' ? 422 : 409, 'reglage_invalide', r.message);
  return jsonResponse({ ok: true, status: r.status });
}

const pendingSchema = z
  .object({
    action: z.enum(['confirm', 'cancel']),
    /** Nombre d'éléments concernés, reconnu après simulation (par catégorie de purge). */
    acknowledged: z.record(z.string(), z.number().int().min(0)).optional(),
  })
  .strict();

/** POST /api/admin/privacy/settings — confirme (par un AUTRE administrateur) ou annule la proposition en attente. */
export async function handleResolveSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ADMIN,
    mutate: true,
    userLimit: { name: 'privacy-settings', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, pendingSchema, 1024);
  if (!body.ok) return body.response;
  const r = await resolvePendingSettings(deps.prisma, actorOf(g), body.data.action, deps.now(), {
    attestKey: deps.config.privacyAttestKey,
    acknowledged: body.data.acknowledged,
  });
  if (!r.ok) {
    if (r.code === 'ack_required')
      return jsonResponse({ erreur: 'simulation_a_reconnaitre', message: r.message, previews: r.previews }, 409);
    return apiError(r.code === 'same_person' ? 403 : r.code === 'invalid' ? 422 : 409, 'confirmation_impossible', r.message);
  }
  return jsonResponse({ ok: true });
}
