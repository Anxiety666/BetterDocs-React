import 'server-only';
import {
  FEEDBACK_REASONS,
  askInConversation,
  deleteAllConversations,
  deleteConversation,
  getConversation,
  getHistoryPreference,
  handleFeedback,
  listConversations,
  listFeedback,
  setHistoryPreference,
  submitFeedback,
  writeAudit,
  ENGINE_ID,
  ENGINE_LABEL_FR,
  MAX_QUESTION,
  type AssistantContext,
  type FeedbackReason,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

/**
 * ZOBIUM INTELLIGENCE (phase 12.1). Lecture/usage : `wiki.view` (ordinaire). Relecture des signalements : `wiki.edit` (sensible).
 * Assistant À RÈGLES : aucun modèle de langage, aucun appel externe. Chaque conversation appartient à UN membre (identifiant interne de
 * la session) : jamais lue, listée ni modifiée par un autre, y compris par un administrateur.
 */
const USE = ['wiki.view'] as const;
const REVIEW = ['wiki.edit'] as const;
const ID = /^[a-z0-9]{10,40}$/;
const SLUG = /^[a-z0-9][a-z0-9._-]{0,120}$/;

const ctxSchema = z
  .object({
    budget: z.number().optional(),
    players: z.number().optional(),
    experience: z.enum(['BEGINNER', 'INTERMEDIATE', 'EXPERT']).optional(),
    wipePhase: z.enum(['START', 'MID', 'LATE']).optional(),
    range: z.enum(['SHORT', 'LONG']).optional(),
    intent: z.string().max(20).optional(),
    slugs: z.array(z.string().max(121)).max(6).optional(),
  })
  .strict();
const askSchema = z
  .object({
    question: z.string().trim().min(2).max(MAX_QUESTION),
    conversationId: z.string().regex(ID).nullable().optional(),
    context: ctxSchema.optional(),
  })
  .strict();
const prefSchema = z.object({ saveHistory: z.boolean() }).strict();
const feedbackSchema = z
  .object({
    reason: z.enum(FEEDBACK_REASONS as unknown as [FeedbackReason, ...FeedbackReason[]]),
    comment: z.string().trim().max(500).nullable().optional(),
    messageId: z.string().regex(ID).optional(),
    question: z.string().trim().max(MAX_QUESTION).optional(),
    answerTitle: z.string().max(200).optional(),
    answerText: z.string().max(1500).optional(),
    slugs: z.array(z.string().regex(SLUG)).max(10).optional(),
  })
  .strict();

/** POST — pose une question. Réponse structurée ; enregistrée dans l'historique seulement si le membre ne l'a pas désactivé. */
export async function handleAssistantAsk(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, mutate: true, userLimit: { name: 'assistant-ask', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const body = await readJson(req, askSchema, 4096);
  if (!body.ok) return body.response;
  const turn = await askInConversation(deps, g.ctx.user.id, {
    conversationId: body.data.conversationId ?? null,
    question: body.data.question,
    clientContext: body.data.context as AssistantContext | undefined,
  });
  if (!turn) return apiError(404, 'introuvable', 'Conversation introuvable ou pleine.');
  return jsonResponse({ ...turn, engine: { id: ENGINE_ID, label: ENGINE_LABEL_FR, usesLanguageModel: false } });
}

/** GET — historique du membre (liste) et son réglage. */
export async function handleAssistantList(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, userLimit: { name: 'assistant-read', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const [conversations, saveHistory] = await Promise.all([
    listConversations(deps.prisma, g.ctx.user.id),
    getHistoryPreference(deps.prisma, g.ctx.user.id),
  ]);
  return jsonResponse({ conversations, saveHistory, engine: { id: ENGINE_ID, label: ENGINE_LABEL_FR, usesLanguageModel: false } });
}

export async function handleAssistantGet(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, userLimit: { name: 'assistant-read', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const c = ID.test(id) ? await getConversation(deps.prisma, g.ctx.user.id, id) : null;
  if (!c) return apiError(404, 'introuvable', 'Conversation introuvable.');
  return jsonResponse({ conversation: c });
}

export async function handleAssistantDelete(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, mutate: true, userLimit: { name: 'assistant-write', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const ok = ID.test(id) && (await deleteConversation(deps.prisma, g.ctx.user.id, id));
  if (!ok) return apiError(404, 'introuvable', 'Conversation introuvable.');
  return jsonResponse({ ok: true });
}

export async function handleAssistantDeleteAll(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, mutate: true, userLimit: { name: 'assistant-write', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({ deleted: await deleteAllConversations(deps.prisma, g.ctx.user.id) });
}

export async function handleAssistantPreference(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, mutate: true, userLimit: { name: 'assistant-write', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const body = await readJson(req, prefSchema, 256);
  if (!body.ok) return body.response;
  await setHistoryPreference(deps.prisma, g.ctx.user.id, body.data.saveHistory);
  return jsonResponse({ saveHistory: body.data.saveHistory });
}

/** POST — signaler une réponse incorrecte (relue par les éditeurs de l'encyclopédie, sans l'identité du membre). */
export async function handleAssistantFeedback(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: USE,
    mutate: true,
    userLimit: { name: 'assistant-feedback', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, feedbackSchema, 8192);
  if (!body.ok) return body.response;
  const r = await submitFeedback(deps.prisma, g.ctx.user.id, body.data);
  if (!r) return apiError(409, 'signalement_refuse', 'Signalement impossible (message introuvable ou trop de signalements en attente).');
  return jsonResponse({ id: r.id }, 201);
}

/** GET — signalements à relire (éditeurs). */
export async function handleAssistantFeedbackList(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: REVIEW, userLimit: { name: 'assistant-review', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const status = new URL(req.url).searchParams.get('status') === 'HANDLED' ? 'HANDLED' : 'OPEN';
  return jsonResponse({ items: await listFeedback(deps.prisma, status) });
}

/** POST — marquer un signalement comme traité. */
export async function handleAssistantFeedbackHandle(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: REVIEW,
    mutate: true,
    userLimit: { name: 'assistant-review', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id) || !(await handleFeedback(deps.prisma, id, g.ctx.user.id, new Date())))
    return apiError(404, 'introuvable', 'Signalement introuvable ou déjà traité.');
  await writeAudit(deps.prisma, {
    category: 'SYSTEM',
    action: 'assistant.feedback_handled',
    actorDiscordId: g.ctx.user.discordId,
    actorName: g.ctx.user.username,
    targetType: 'AssistantFeedback',
    targetId: id,
    ip: g.ip,
  });
  return jsonResponse({ ok: true });
}
