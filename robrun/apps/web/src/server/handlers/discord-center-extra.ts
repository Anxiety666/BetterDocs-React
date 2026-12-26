import 'server-only';
import {
  addReason,
  applySanction,
  cancelScheduled,
  composeSchema,
  createReport,
  listCases,
  listPinned,
  listReasons,
  listReports,
  listScheduled,
  memberPreview,
  moderationAuditLog,
  moderationOverview,
  pollSchema,
  prepareSanction,
  resolveReport,
  scheduleAnnouncement,
  setPinned,
  setReaction,
  setReasonActive,
  SANCTION_ACTIONS,
  SANCTION_PERMISSION,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { actorOf, BASE, centerDeps, hasPerm, idOk, READ, refuse } from './discord-center';
import { readJson } from './http';

const MOD = ['admin.access', 'discord.moderation.view'] as const;

// ---------------------------------------------------------------------------------------------------------------- réactions, épingles, profil

const reactionBody = z.object({
  emoji: z.union([
    z.object({ unicode: z.string().min(1).max(16) }).strict(),
    z.object({ emojiId: z.string().regex(/^\d{17,20}$/) }).strict(),
  ]),
  on: z.boolean(),
});

/** POST — ajoute ou retire la réaction DU BOT sur un message (jamais celle d'un membre). */
export async function handleCenterReaction(deps: Deps, req: Request, channelId: string, messageId: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [...READ, 'discord.messages.react'],
    mutate: true,
    userLimit: { name: 'discord-react', limit: 40, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!idOk(channelId) || !idOk(messageId)) return apiError(404, 'introuvable', 'Introuvable.');
  const body = await readJson(req, reactionBody, 2_000);
  if (!body.ok) return body.response;
  const r = await setReaction(centerDeps(deps), actorOf(g), { channelId, messageId, ...body.data });
  return r.ok ? jsonResponse(r.outcome) : refuse(r);
}

/** GET — messages épinglés du salon (lecture). */
export async function handleCenterPins(deps: Deps, req: Request, channelId: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: READ, fresh: true, userLimit: { name: 'discord-read', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!idOk(channelId)) return apiError(404, 'salon_introuvable', 'Salon introuvable.');
  const r = await listPinned(centerDeps(deps), actorOf(g), channelId);
  return r.ok ? jsonResponse({ pins: r.pins }) : refuse(r);
}

/** PUT = épingler, DELETE = désépingler. */
export async function handleCenterPin(deps: Deps, req: Request, channelId: string, messageId: string, pinned: boolean): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [...READ, 'discord.messages.pin'],
    mutate: true,
    userLimit: { name: 'discord-pin', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!idOk(channelId) || !idOk(messageId)) return apiError(404, 'introuvable', 'Introuvable.');
  const r = await setPinned(centerDeps(deps), actorOf(g), { channelId, messageId, pinned });
  return r.ok ? jsonResponse(r.outcome) : refuse(r);
}

/** GET — aperçu d'un membre (informations accessibles au bot seulement). */
export async function handleCenterMember(deps: Deps, req: Request, userId: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: READ, userLimit: { name: 'discord-member', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!idOk(userId)) return apiError(404, 'membre_introuvable', 'Membre introuvable.');
  const r = await memberPreview(centerDeps(deps), actorOf(g), userId);
  return r.ok ? jsonResponse(r.member) : refuse(r);
}

// ---------------------------------------------------------------------------------------------------------------- annonces programmées

const SCHED = [...BASE, 'discord.schedule.manage'] as const;

/** GET — annonces en attente (`?vue=historique` : publiées, annulées, en échec). */
export async function handleScheduleList(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: SCHED, userLimit: { name: 'discord-schedule-read', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const history = new URL(req.url).searchParams.get('vue') === 'historique';
  const r = await listScheduled(centerDeps(deps), actorOf(g), { status: history ? 'history' : 'open' });
  return r.ok ? jsonResponse({ items: r.items }) : refuse(r);
}

const scheduleBody = z.object({
  channelId: z.string().regex(/^\d{17,20}$/),
  title: z.string().min(1).max(80),
  compose: z.unknown(),
  poll: z.unknown().optional(),
  scheduledFor: z.string().max(40),
  idempotencyKey: z.string().min(16).max(64),
  confirm: z.object({ collective: z.string().max(60).nullish(), sensitive: z.boolean().optional() }).default({}),
});

/** POST — programme une annonce (ou un sondage) : la planification passe par la file de SMART AUTOMATION. */
export async function handleScheduleCreate(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [...SCHED, 'discord.messages.send'],
    mutate: true,
    fresh: true,
    userLimit: { name: 'discord-schedule', limit: 15, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, scheduleBody, 120_000);
  if (!body.ok) return body.response;
  const compose = composeSchema.safeParse(body.data.compose);
  if (!compose.success) return apiError(422, 'message_invalide', 'Message invalide.');
  if (compose.data.workshopTemplateId)
    return apiError(422, 'modele_non_programmable', 'Un modèle de l’atelier SMART ne peut pas être programmé.');
  let poll = null;
  if (body.data.poll !== undefined && body.data.poll !== null) {
    if (!hasPerm(g, 'discord.polls.create')) return apiError(403, 'acces_refuse', 'Vous n’avez pas la permission de créer des sondages.');
    const p = pollSchema.safeParse(body.data.poll);
    if (!p.success) return apiError(422, 'sondage_invalide', 'Sondage invalide.');
    poll = p.data;
  }
  const r = await scheduleAnnouncement(centerDeps(deps), actorOf(g), {
    channelId: body.data.channelId,
    title: body.data.title,
    compose: compose.data,
    poll,
    scheduledFor: body.data.scheduledFor,
    idempotencyKey: body.data.idempotencyKey,
    confirm: body.data.confirm,
  });
  return r.ok ? jsonResponse({ announcement: r.announcement }, r.replay ? 200 : 201) : refuse(r);
}

/** DELETE — annule une annonce avant sa publication. */
export async function handleScheduleCancel(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: SCHED,
    mutate: true,
    fresh: true,
    userLimit: { name: 'discord-schedule', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const r = await cancelScheduled(centerDeps(deps), actorOf(g), id);
  return r.ok ? jsonResponse({ announcement: r.announcement }) : refuse(r);
}

// ---------------------------------------------------------------------------------------------------------------- modération

/** GET — possibilités, droits Discord de l'administrateur et du bot, motifs. */
export async function handleModOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MOD, fresh: true });
  if (!g.ok) return g.response;
  const r = await moderationOverview(centerDeps(deps), actorOf(g));
  if (!r.ok) return refuse(r);
  const can = Object.fromEntries(SANCTION_ACTIONS.map((a) => [a, hasPerm(g, SANCTION_PERMISSION[a])])) as Record<
    (typeof SANCTION_ACTIONS)[number],
    boolean
  >;
  return jsonResponse({
    ...r.overview,
    can,
    manage: hasPerm(g, 'discord.moderation.manage'),
    canReport: hasPerm(g, 'discord.messages.read'),
  });
}

/** GET — historique des sanctions (`?cible=` filtre un membre). */
export async function handleModCases(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MOD, userLimit: { name: 'discord-mod-read', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const target = new URL(req.url).searchParams.get('cible') ?? undefined;
  const r = await listCases(centerDeps(deps), actorOf(g), target ? { targetId: target } : {});
  return r.ok ? jsonResponse({ items: r.items }) : refuse(r);
}

const sanctionBody = z.object({
  action: z.enum(SANCTION_ACTIONS),
  targetId: z.string().regex(/^\d{17,20}$/),
  reasonId: z.string().max(40).nullable().default(null),
  reason: z.string().max(400).default(''),
  durationMinutes: z.number().int().min(1).max(40_320).optional(),
  deleteDays: z.number().int().min(0).max(7).default(0),
  channelId: z
    .string()
    .regex(/^\d{17,20}$/)
    .nullable()
    .default(null),
  messageId: z
    .string()
    .regex(/^\d{17,20}$/)
    .nullable()
    .default(null),
  /** Aperçu seulement : rien n'est appliqué ni écrit. */
  dryRun: z.boolean().default(false),
  idempotencyKey: z.string().min(16).max(64).optional(),
  confirm: z.boolean().default(false),
  phrase: z.string().max(40).nullish(),
});

/** POST — aperçu (`dryRun`) ou application d'une sanction : permission propre à l'action + droits Discord + hiérarchie, relus en direct. */
export async function handleModSanction(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MOD,
    mutate: true,
    fresh: true,
    userLimit: { name: 'discord-sanction', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, sanctionBody, 10_000);
  if (!body.ok) return body.response;
  const { dryRun, idempotencyKey, confirm, phrase, ...input } = body.data;
  if (!hasPerm(g, SANCTION_PERMISSION[input.action]))
    return apiError(403, 'acces_refuse', 'Vous n’avez pas la permission nécessaire pour cette action de modération.');
  const cd = centerDeps(deps);
  if (dryRun) {
    const r = await prepareSanction(cd, actorOf(g), input);
    return r.ok ? jsonResponse(r.preview) : refuse(r);
  }
  if (!idempotencyKey) return apiError(422, 'cle_invalide', 'Clé d’idempotence requise.');
  const r = await applySanction(cd, actorOf(g), { ...input, idempotencyKey, confirm, phrase: phrase ?? null });
  if (!r.ok) return refuse(r);
  deps.logger.info('Action de modération appliquée', { action: r.case.action, status: r.case.status });
  return jsonResponse({ case: r.case }, r.case.replay ? 200 : 201);
}

/** GET — signalements internes (`?statut=`). */
export async function handleModReports(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MOD, userLimit: { name: 'discord-mod-read', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const s = new URL(req.url).searchParams.get('statut');
  const status = s === 'DISMISSED' || s === 'ACTIONED' ? s : 'OPEN';
  const r = await listReports(centerDeps(deps), actorOf(g), { status });
  return r.ok ? jsonResponse({ items: r.items }) : refuse(r);
}

const reportBody = z.object({
  channelId: z.string().regex(/^\d{17,20}$/),
  messageId: z.string().regex(/^\d{17,20}$/),
  note: z.string().min(3).max(600),
});

/** POST — signale un message (enregistrement interne ; aucun effet sur Discord). */
export async function handleModReportCreate(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [...MOD, 'discord.channels.view', 'discord.messages.read'],
    mutate: true,
    userLimit: { name: 'discord-report', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, reportBody, 5_000);
  if (!body.ok) return body.response;
  const r = await createReport(centerDeps(deps), actorOf(g), body.data);
  return r.ok ? jsonResponse({ report: r.report }, 201) : refuse(r);
}

const reportResolve = z.object({ status: z.enum(['DISMISSED', 'ACTIONED']), caseId: z.string().max(40).nullish() });

/** PATCH — classe un signalement. */
export async function handleModReportResolve(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: [...MOD, 'discord.moderation.manage'], mutate: true, fresh: true });
  if (!g.ok) return g.response;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return apiError(404, 'signalement_introuvable', 'Signalement introuvable.');
  const body = await readJson(req, reportResolve, 2_000);
  if (!body.ok) return body.response;
  const r = await resolveReport(centerDeps(deps), actorOf(g), id, { status: body.data.status, caseId: body.data.caseId ?? null });
  return r.ok ? jsonResponse({ report: r.report }) : refuse(r);
}

/** GET — motifs (`?tous=1` : y compris désactivés, pour qui gère). */
export async function handleModReasons(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MOD });
  if (!g.ok) return g.response;
  const all = new URL(req.url).searchParams.get('tous') === '1' && hasPerm(g, 'discord.moderation.manage');
  return jsonResponse({ items: await listReasons(centerDeps(deps), { all }) });
}

const reasonBody = z.object({ label: z.string().min(3).max(80) });

/** POST — ajoute un motif. */
export async function handleModReasonAdd(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: [...MOD, 'discord.moderation.manage'], mutate: true, fresh: true });
  if (!g.ok) return g.response;
  const body = await readJson(req, reasonBody, 1_000);
  if (!body.ok) return body.response;
  const r = await addReason(centerDeps(deps), actorOf(g), body.data.label);
  return r.ok ? jsonResponse({ reason: r.reason }, 201) : refuse(r);
}

const reasonToggle = z.object({ active: z.boolean() });

/** PATCH — active ou désactive un motif. */
export async function handleModReasonToggle(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: [...MOD, 'discord.moderation.manage'], mutate: true, fresh: true });
  if (!g.ok) return g.response;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return apiError(404, 'motif_introuvable', 'Motif introuvable.');
  const body = await readJson(req, reasonToggle, 500);
  if (!body.ok) return body.response;
  const r = await setReasonActive(centerDeps(deps), actorOf(g), id, body.data.active);
  return r.ok ? jsonResponse({ reason: r.reason }) : refuse(r);
}

/** GET — entrées de modération du journal officiel du serveur (droit Discord de l'administrateur ET du bot). */
export async function handleModAudit(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MOD,
    fresh: true,
    userLimit: { name: 'discord-mod-audit', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const r = await moderationAuditLog(centerDeps(deps), actorOf(g));
  return r.ok ? jsonResponse({ entries: r.entries }) : refuse(r);
}
