import 'server-only';
import {
  centerLog,
  centerOverview,
  composeSchema,
  explainInternalRefusal,
  runCenterDiagnostic,
  pollSchema,
  type PollInput,
  deleteDraft,
  deleteMessage,
  editMessage,
  getCenterSettings,
  listDrafts,
  listWorkshopTemplates,
  myRecentSends,
  previewMessage,
  readMessages,
  saveCenterSettings,
  saveDraft,
  sendMessage,
  COLLECTIVE_CONFIRMATION,
  ATTACHMENT_LIMITS,
  ALLOWED_EXTENSIONS,
  type CenterActor,
  type CenterDeps,
  type CenterFailure,
  type RawFile,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

/**
 * DISCORD CONTROL CENTER (phase 13.7.3). Toutes les routes : session + `admin.access` + permission propre (sensibles, jamais accordées
 * automatiquement ; les administrateurs principaux détiennent tout le catalogue). Le serveur, le salon, les droits Discord du bot ET
 * de l'administrateur sont revérifiés à chaque requête par le cœur. Le jeton du bot ne quitte jamais le serveur.
 */
export const BASE = ['admin.access', 'discord.channels.view'] as const;
export const READ = [...BASE, 'discord.messages.read'] as const;
export const SEND = [...BASE, 'discord.messages.send'] as const;

export const actorOf = (g: { ctx: { user: { id: string; discordId: string; username: string } }; ip: string }): CenterActor => ({
  userId: g.ctx.user.id,
  discordId: g.ctx.user.discordId,
  username: g.ctx.user.username,
  ip: g.ip,
});

export const centerDeps = (deps: Deps): CenterDeps => ({
  prisma: deps.prisma,
  discord: deps.discord,
  guildId: deps.config.guildId,
  now: deps.now,
  ...(deps.config.appOrigin ? { siteUrl: deps.config.appOrigin } : {}),
});

export function refuse(f: CenterFailure): Response {
  const headers: Record<string, string> = f.status === 503 ? { 'retry-after': '15' } : {};
  const explain = explainInternalRefusal(f.code);
  return jsonResponse({ erreur: f.code, message: f.message, ...(explain ? { explain } : {}), ...(f.extra ?? {}) }, f.status, headers);
}

export const idOk = (s: string) => /^\d{17,20}$/.test(s);
export const hasPerm = (g: { ctx: { permissions: unknown } }, k: string) => (g.ctx.permissions as ReadonlySet<string>).has(k);

/** GET — organisation du serveur visible par l'administrateur, état de la connexion et des intents. */
export async function handleCenterOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: BASE, fresh: true });
  if (!g.ok) return g.response;
  const r = await centerOverview(centerDeps(deps), actorOf(g));
  if (!r.ok) return refuse(r);
  return jsonResponse({
    ...r.overview,
    can: {
      read: hasPerm(g, 'discord.messages.read'),
      send: hasPerm(g, 'discord.messages.send'),
      attach: hasPerm(g, 'discord.attachments.send'),
      edit: hasPerm(g, 'discord.messages.edit_own'),
      delete: hasPerm(g, 'discord.messages.delete_own'),
      audit: hasPerm(g, 'discord.audit.view'),
      settings: hasPerm(g, 'discord.settings.manage'),
      smart: hasPerm(g, 'automation.view'),
      react: hasPerm(g, 'discord.messages.react'),
      pin: hasPerm(g, 'discord.messages.pin'),
      poll: hasPerm(g, 'discord.polls.create'),
      schedule: hasPerm(g, 'discord.schedule.manage'),
      moderation: hasPerm(g, 'discord.moderation.view'),
    },
    limits: { files: ATTACHMENT_LIMITS.files, fileBytes: ATTACHMENT_LIMITS.fileBytes, extensions: ALLOWED_EXTENSIONS },
    collectivePhrase: COLLECTIVE_CONFIRMATION,
    me: { userId: g.ctx.user.id },
  });
}

const readQuery = z.object({
  before: z
    .string()
    .regex(/^\d{17,20}$/)
    .optional(),
  after: z
    .string()
    .regex(/^\d{17,20}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  /** Rafraîchissement périodique du salon déjà ouvert : jamais journalisé comme une ouverture. */
  refresh: z.literal('1').optional(),
});

/** GET — messages d'un salon, à la demande (`before` = plus anciens, `after` = suivi des nouveaux). */
export async function handleCenterMessages(deps: Deps, req: Request, channelId: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: READ, fresh: true, userLimit: { name: 'discord-read', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!idOk(channelId)) return apiError(404, 'salon_introuvable', 'Salon introuvable.');
  const url = new URL(req.url);
  const q = readQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!q.success) return apiError(400, 'requete_invalide', 'Paramètres invalides.');
  const r = await readMessages(centerDeps(deps), actorOf(g), channelId, {
    ...(q.data.before ? { before: q.data.before } : {}),
    ...(q.data.after ? { after: q.data.after } : {}),
    ...(q.data.limit ? { limit: q.data.limit } : {}),
    ...(q.data.refresh ? { silent: true } : {}),
  });
  if (!r.ok) return refuse(r);
  const paged = url.searchParams.has('before') || url.searchParams.has('after');
  const recent = paged ? [] : await myRecentSends(deps, g.ctx.user.id, channelId);
  return jsonResponse({ ...r.page, recent });
}

const sendBody = z.object({
  compose: z.unknown(),
  poll: z.unknown().optional(),
  idempotencyKey: z.string().min(16).max(64),
  confirm: z.object({ collective: z.string().max(60).nullish(), sensitive: z.boolean().optional() }).default({}),
});

const MAX_BODY = ATTACHMENT_LIMITS.totalBytes + 512 * 1024;

type Parsed =
  | {
      ok: true;
      compose: unknown;
      poll?: unknown;
      idem: string;
      confirm: { collective?: string | null; sensitive?: boolean };
      files: RawFile[];
    }
  | { ok: false; response: Response };

/** Lit le corps en flux et s'arrête dès que `max` octets sont dépassés (null) : jamais de lecture non bornée. */
export async function readCapped(req: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** Corps JSON (sans fichier) ou multipart (`payload` JSON + `files`). */
async function readSend(req: Request): Promise<Parsed> {
  const type = (req.headers.get('content-type') ?? '').toLowerCase();
  if (type.startsWith('multipart/form-data')) {
    const declared = req.headers.get('content-length');
    if (declared !== null && !(Number(declared) <= MAX_BODY))
      return { ok: false, response: apiError(413, 'corps_trop_volumineux', 'Pièces jointes trop volumineuses.') };
    // Le Content-Length peut manquer (transfert fragmenté) ou mentir : le corps est lu en flux avec un plafond ferme, AVANT tout formData().
    const raw = await readCapped(req, MAX_BODY).catch(() => 'aborted' as const);
    if (raw === 'aborted') return { ok: false, response: apiError(400, 'requete_invalide', 'Corps de requête invalide.') };
    if (!raw) return { ok: false, response: apiError(413, 'corps_trop_volumineux', 'Pièces jointes trop volumineuses.') };
    let form: FormData;
    try {
      form = await new Request(req.url, {
        method: 'POST',
        headers: { 'content-type': req.headers.get('content-type') ?? type },
        body: raw,
      }).formData();
    } catch {
      return { ok: false, response: apiError(400, 'requete_invalide', 'Corps de requête invalide.') };
    }
    const payload = form.get('payload');
    if (typeof payload !== 'string' || payload.length > 120_000)
      return { ok: false, response: apiError(400, 'requete_invalide', 'Corps de requête invalide.') };
    let json: unknown;
    try {
      json = JSON.parse(payload);
    } catch {
      return { ok: false, response: apiError(400, 'requete_invalide', 'Corps de requête invalide.') };
    }
    const p = sendBody.safeParse(json);
    if (!p.success) return { ok: false, response: apiError(400, 'requete_invalide', 'Corps de requête invalide.') };
    const files: RawFile[] = [];
    for (const f of form.getAll('files')) {
      if (typeof f === 'string') return { ok: false, response: apiError(400, 'requete_invalide', 'Fichier invalide.') };
      if (f.size > ATTACHMENT_LIMITS.fileBytes)
        return { ok: false, response: apiError(413, 'fichier_trop_gros', 'Un fichier dépasse la taille autorisée.') };
      files.push({ name: f.name, size: f.size, data: new Uint8Array(await f.arrayBuffer()) });
    }
    return { ok: true, compose: p.data.compose, poll: p.data.poll, idem: p.data.idempotencyKey, confirm: p.data.confirm, files };
  }
  const body = await readJson(req, sendBody, 120_000);
  if (!body.ok) return body;
  return {
    ok: true,
    compose: body.data.compose,
    poll: body.data.poll,
    idem: body.data.idempotencyKey,
    confirm: body.data.confirm,
    files: [],
  };
}

async function sendLike(deps: Deps, req: Request, channelId: string, dryRun: boolean): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: SEND,
    mutate: true,
    userLimit: { name: dryRun ? 'discord-preview' : 'discord-send', limit: dryRun ? 60 : 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!idOk(channelId)) return apiError(404, 'salon_introuvable', 'Salon introuvable.');
  const body = await readSend(req);
  if (!body.ok) return body.response;
  if (body.files.length > 0 && !hasPerm(g, 'discord.attachments.send'))
    return apiError(403, 'acces_refuse', 'Vous n’avez pas la permission d’envoyer des pièces jointes.');
  const compose = composeSchema.safeParse(body.compose);
  if (!compose.success)
    return jsonResponse(
      { erreur: 'message_invalide', message: 'Message invalide.', champs: compose.error.issues.slice(0, 5).map((i) => i.path.join('.')) },
      422,
    );
  if (compose.data.workshopTemplateId && !hasPerm(g, 'automation.view'))
    return apiError(403, 'acces_refuse', 'L’atelier SMART exige la permission de voir les automatisations.');
  let poll: PollInput | null = null;
  if (body.poll !== undefined && body.poll !== null) {
    if (!hasPerm(g, 'discord.polls.create')) return apiError(403, 'acces_refuse', 'Vous n’avez pas la permission de créer des sondages.');
    const pp = pollSchema.safeParse(body.poll);
    if (!pp.success) return apiError(422, 'sondage_invalide', 'Sondage invalide (question, 2 à 10 réponses, durée 1 à 768 h).');
    poll = pp.data;
  }
  const cd = centerDeps(deps);
  if (dryRun) {
    const r = await previewMessage(cd, actorOf(g), { channelId, compose: compose.data, files: body.files, poll });
    return r.ok ? jsonResponse(r.preview) : refuse(r);
  }
  const r = await sendMessage(cd, actorOf(g), {
    channelId,
    compose: compose.data,
    files: body.files,
    poll,
    idempotencyKey: body.idem,
    confirm: body.confirm,
  });
  if (!r.ok) return refuse(r);
  deps.logger.info('Message du DISCORD CONTROL CENTER publié', { status: r.outcome.status });
  return jsonResponse({ ...r.outcome }, r.outcome.replay ? 200 : 201);
}

/** POST — aperçu (aucun envoi, aucune écriture) : corps final, avertissements, confirmations requises. */
export const handleCenterPreview = (deps: Deps, req: Request, channelId: string) => sendLike(deps, req, channelId, true);
/** POST — envoi (message, réponse, embed, pièces jointes) sous l'identité du bot. */
export const handleCenterSend = (deps: Deps, req: Request, channelId: string) => sendLike(deps, req, channelId, false);

const editBody = z.object({ compose: z.unknown(), idempotencyKey: z.string().min(16).max(64) });

/** PATCH — modifie un message d'El Zobbot (jamais celui d'un membre). */
export async function handleCenterEdit(deps: Deps, req: Request, channelId: string, messageId: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [...SEND, 'discord.messages.edit_own'],
    mutate: true,
    userLimit: { name: 'discord-edit', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!idOk(channelId) || !idOk(messageId)) return apiError(404, 'introuvable', 'Introuvable.');
  const body = await readJson(req, editBody, 120_000);
  if (!body.ok) return body.response;
  const compose = composeSchema.safeParse(body.data.compose);
  if (!compose.success) return apiError(422, 'message_invalide', 'Message invalide.');
  if (compose.data.workshopTemplateId && !hasPerm(g, 'automation.view'))
    return apiError(403, 'acces_refuse', 'L’atelier SMART exige la permission de voir les automatisations.');
  const r = await editMessage(centerDeps(deps), actorOf(g), {
    channelId,
    messageId,
    compose: compose.data,
    idempotencyKey: body.data.idempotencyKey,
  });
  return r.ok ? jsonResponse(r.outcome) : refuse(r);
}

const deleteBody = z.object({ idempotencyKey: z.string().min(16).max(64), confirm: z.boolean() });

/** DELETE — supprime un message d'El Zobbot après confirmation explicite. */
export async function handleCenterDelete(deps: Deps, req: Request, channelId: string, messageId: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [...SEND, 'discord.messages.delete_own'],
    mutate: true,
    userLimit: { name: 'discord-delete', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!idOk(channelId) || !idOk(messageId)) return apiError(404, 'introuvable', 'Introuvable.');
  const body = await readJson(req, deleteBody, 2_000);
  if (!body.ok) return body.response;
  const r = await deleteMessage(centerDeps(deps), actorOf(g), { channelId, messageId, ...body.data });
  return r.ok ? jsonResponse(r.outcome) : refuse(r);
}

/** GET — brouillons et modèles réutilisables (+ modèles de l'atelier SMART pour qui peut les voir). */
export async function handleCenterDrafts(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: SEND });
  if (!g.ok) return g.response;
  const smart = hasPerm(g, 'automation.view') ? (await listWorkshopTemplates(deps.prisma)).map((t) => ({ id: t.id, name: t.name })) : [];
  return jsonResponse({ drafts: await listDrafts(deps, actorOf(g)), smartTemplates: smart });
}

const draftBody = z.object({
  id: z.string().max(40).nullish(),
  kind: z.enum(['DRAFT', 'TEMPLATE']),
  name: z.string().min(1).max(80),
  channelId: z
    .string()
    .regex(/^\d{17,20}$/)
    .nullable(),
  compose: z.unknown(),
});

/** POST — enregistre un brouillon ou un modèle. */
export async function handleCenterDraftSave(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: SEND, mutate: true, userLimit: { name: 'discord-draft', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const body = await readJson(req, draftBody, 60_000);
  if (!body.ok) return body.response;
  const r = await saveDraft(deps, actorOf(g), { ...body.data, id: body.data.id ?? null });
  return r.ok ? jsonResponse({ draft: r.draft }) : refuse(r);
}

/** DELETE — supprime un brouillon ou un modèle (`?id=`). */
export async function handleCenterDraftDelete(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: SEND, mutate: true });
  if (!g.ok) return g.response;
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!/^[a-z0-9]{10,40}$/.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  return (await deleteDraft(deps, actorOf(g), id)) ? jsonResponse({ ok: true }) : apiError(404, 'introuvable', 'Brouillon introuvable.');
}

/** GET — réglages du module. */
export async function handleCenterSettingsGet(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['admin.access', 'discord.settings.manage'] });
  if (!g.ok) return g.response;
  return jsonResponse(await getCenterSettings(deps.prisma));
}

const settingsBody = z.object({
  readEnabled: z.boolean(),
  sendEnabled: z.boolean(),
  blockedChannelIds: z.array(z.string().regex(/^\d{17,20}$/)).max(200),
});

/** PUT — active ou désactive la lecture/l'écriture, exclut des salons (audité). */
export async function handleCenterSettingsPut(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['admin.access', 'discord.settings.manage'], mutate: true });
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsBody, 20_000);
  if (!body.ok) return body.response;
  const r = await saveCenterSettings(deps, actorOf(g), body.data);
  return r.ok ? jsonResponse(r.settings) : refuse(r);
}

/** GET — journal d'administration du module. */
export async function handleCenterLog(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['admin.access', 'discord.audit.view'] });
  if (!g.ok) return g.response;
  return jsonResponse({ entries: await centerLog(centerDeps(deps), actorOf(g)) });
}

/**
 * GET — diagnostic NON DESTRUCTIF (lectures seules : aucun message n'est envoyé). Réservé à `discord.settings.manage` ; la session est
 * revérifiée en direct. Aucun jeton ni secret n'est renvoyé.
 */
export async function handleCenterDiagnostic(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['admin.access', 'discord.channels.view', 'discord.settings.manage'],
    fresh: true,
    userLimit: { name: 'discord-diagnostic', limit: 12, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const report = await runCenterDiagnostic(
    centerDeps(deps),
    actorOf(g),
    { send: hasPerm(g, 'discord.messages.send') },
    {
      automationVisible: hasPerm(g, 'automation.view'),
    },
  );
  return jsonResponse(report);
}
