import 'server-only';
import {
  FEEDBACK_REASONS,
  askInConversation,
  clanAnswer,
  deleteAllConversations,
  deleteConversation,
  getConversation,
  getHistoryPreference,
  assistantInsights,
  handleFeedback,
  listConversations,
  listFeedback,
  renameConversation,
  setHistoryPreference,
  submitFeedback,
  writeAudit,
  ENGINE_ID,
  sharedSemanticStatus,
  ENGINE_LABEL_FR,
  LIMITS,
  assistantStats,
  clearMemory,
  getMemoryState,
  setMemorySettings,
  checkAssistantUse,
  getAssistantSettings,
  knowledgeCoverage,
  knowledgeDiagnostic,
  listUnanswered,
  recordQuestion,
  sanitizeContext,
  saveAssistantSettings,
  testAssistantQuestion,
  validateAssistantSettings,
  MAX_QUESTION,
  type AssistantContext,
  type FeedbackReason,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';
import { getWebLlm } from '../llm';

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
    budget: z.number().int().min(0).max(1_000_000_000_000).optional(),
    players: z.number().int().min(1).max(16).optional(),
    experience: z.enum(['BEGINNER', 'INTERMEDIATE', 'EXPERT']).optional(),
    wipePhase: z.enum(['START', 'MID', 'LATE']).optional(),
    range: z.enum(['SHORT', 'LONG']).optional(),
    intent: z.string().max(20).optional(),
    slugs: z.array(z.string().regex(SLUG)).max(6).optional(),
    // Mémoire de conversation (phase 13.2.1) : tout est re-borné par `sanitizeContext` côté serveur.
    last: z.record(z.string(), z.unknown()).optional(),
    topics: z.array(z.record(z.string(), z.unknown())).max(6).optional(),
    goals: z.array(z.string().max(20)).max(4).optional(),
    equipment: z.array(z.string().max(80)).max(12).optional(),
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
  const body = await readJson(req, askSchema, 16384);
  if (!body.ok) return body.response;
  const verdict = await checkAssistantUse(deps, 'WEB', g.ctx.user.id);
  if (!verdict.ok) {
    await recordQuestion(deps.prisma, { channel: 'WEB', question: body.data.question, answer: null, latencyMs: 0 });
    return apiError(
      verdict.reason === 'DISABLED' ? 503 : 429,
      verdict.reason === 'DISABLED' ? 'assistant_desactive' : 'limite_atteinte',
      verdict.message,
    );
  }
  // Questions sur le clan ou sur soi : compagnon déterministe du QG (droits recalculés, jamais enregistré ni envoyé à un modèle).
  const clan = await clanAnswer(
    deps.prisma,
    {
      discordId: g.ctx.user.discordId,
      userId: g.ctx.user.id,
      roleIds: g.ctx.roleIds,
      permissions: g.ctx.permissions,
      username: g.ctx.user.username,
    },
    body.data.question,
    new Date(),
    (body.data.context as AssistantContext | undefined) ?? {},
  );
  if (clan)
    return jsonResponse({
      conversationId: null,
      answer: clan,
      saved: false,
      engine: { id: ENGINE_ID, label: ENGINE_LABEL_FR, usesLanguageModel: false },
    });
  const started = Date.now();
  const llm = getWebLlm(deps);
  const turn = await askInConversation({ ...deps, llm }, g.ctx.user.id, {
    conversationId: body.data.conversationId ?? null,
    question: body.data.question,
    clientContext: body.data.context as AssistantContext | undefined,
    allowLlm: true,
  });
  if (!turn) return apiError(404, 'introuvable', 'Conversation introuvable ou pleine.');
  await recordQuestion(deps.prisma, { channel: 'WEB', question: body.data.question, answer: turn.answer, latencyMs: Date.now() - started });
  // `usesLanguageModel` n'est vrai que si CETTE réponse a réellement été rédigée avec un modèle (jamais pour un fournisseur simulé).
  const real = Boolean(turn.answer.llm && !turn.answer.llm.simulated);
  return jsonResponse({ ...turn, engine: { id: ENGINE_ID, label: ENGINE_LABEL_FR, usesLanguageModel: real } });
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

const renameSchema = z.object({ title: z.string().trim().min(1).max(80) }).strict();
/** PATCH — renomme une conversation du membre (jamais celle d'un autre : 404). */
export async function handleAssistantRename(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, mutate: true, userLimit: { name: 'assistant-write', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const body = await readJson(req, renameSchema, 512);
  if (!body.ok) return body.response;
  if (!ID.test(id) || !(await renameConversation(deps.prisma, g.ctx.user.id, id, body.data.title)))
    return apiError(404, 'introuvable', 'Conversation introuvable.');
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

// ───────────────────────────── administration (phase 12.2)
/** Lecture et test : `wiki.edit` ; réglages (activation, limites) : `wiki.manage`. Aucune conversation ni identité de membre n'est exposée. */
const MANAGE = ['wiki.manage'] as const;
const settingsSchema = z
  .object({
    siteEnabled: z.boolean().optional(),
    discordEnabled: z.boolean().optional(),
    perMinute: z.number().int().min(LIMITS.perMinute.min).max(LIMITS.perMinute.max).optional(),
    perDay: z.number().int().min(LIMITS.perDay.min).max(LIMITS.perDay.max).optional(),
    logUnanswered: z.boolean().optional(),
  })
  .strict();
const testSchema = z.object({ question: z.string().trim().min(2).max(MAX_QUESTION), context: ctxSchema.optional() }).strict();

/** GET — tableau de bord de l'assistant : réglages, statistiques, questions sans réponse, couverture de l'encyclopédie. */
export async function handleAssistantAdminOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: REVIEW, userLimit: { name: 'assistant-review', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const days = new URL(req.url).searchParams.get('days') === '30' ? 30 : 7;
  const [settings, stats, unanswered, coverage, knowledge, embeddedPassages] = await Promise.all([
    getAssistantSettings(deps.prisma),
    assistantStats(deps.prisma, days),
    listUnanswered(deps.prisma, days),
    knowledgeCoverage(deps.prisma),
    knowledgeDiagnostic(deps.prisma),
    deps.prisma.knowledgeEmbedding.count(),
  ]);
  // Second avis sémantique (lecture seule, aucune donnée de membre) : désactivé par défaut en production.
  const sem = sharedSemanticStatus();
  return jsonResponse({
    semantic: {
      enabled: sem.enabled,
      model: sem.model,
      embeddedPassages,
      state: sem.stats?.state ?? (sem.enabled ? 'idle' : 'off'),
      requests: sem.stats?.requests ?? 0,
      cacheHits: sem.stats?.cacheHits ?? 0,
      failures: sem.stats?.failures ?? 0,
      lastError: sem.stats?.lastError ?? null,
    },
    settings,
    stats,
    unanswered,
    coverage,
    knowledge,
    limits: LIMITS,
    canManage: g.ctx.permissions.has('wiki.manage'),
    engine: { id: ENGINE_ID, label: ENGINE_LABEL_FR, usesLanguageModel: false },
  });
}

/** PUT — activer/désactiver l'assistant par canal, fixer les limites d'usage. Écriture sensible, auditée (noms de champs seulement). */
export async function handleAssistantAdminSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'assistant-settings', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsSchema, 512);
  if (!body.ok) return body.response;
  const invalid = validateAssistantSettings(body.data);
  if (invalid) return apiError(400, 'validation', invalid);
  const settings = await saveAssistantSettings(deps.prisma, body.data);
  await writeAudit(deps.prisma, {
    category: 'SYSTEM',
    action: 'assistant.settings_updated',
    actorDiscordId: g.ctx.user.discordId,
    actorName: g.ctx.user.username,
    targetType: 'AssistantSettings',
    targetId: 'default',
    details: { fields: Object.keys(body.data) },
    ip: g.ip,
  });
  return jsonResponse({ settings });
}

/** POST — test manuel : pose une question comme un membre (sans conversation, sans limite), pour vérifier ou reproduire une réponse. */
export async function handleAssistantAdminTest(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: REVIEW,
    mutate: true,
    userLimit: { name: 'assistant-test', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, testSchema, 4096);
  if (!body.ok) return body.response;
  const r = await testAssistantQuestion(deps, body.data.question, sanitizeContext(body.data.context));
  return jsonResponse({ ...r, engine: { id: ENGINE_ID, label: ENGINE_LABEL_FR, usesLanguageModel: false } });
}

// ───────────────────────────── mémoire personnelle du membre (phase 13.2.1)
const memorySchema = z
  .object({ memoryOn: z.boolean().optional(), aiPrefs: z.boolean().optional(), discordSync: z.boolean().optional() })
  .strict();

/** GET — réglages et contenu de SA mémoire (jamais celle d'un autre membre : l'identifiant vient de la session). */
export async function handleAssistantMemoryGet(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, userLimit: { name: 'assistant-read', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({ memory: await getMemoryState(deps.prisma, g.ctx.user.id) });
}

/** PUT — activer/couper la mémoire, l'envoi des préférences au modèle, la continuité avec Discord (tout désactivé par défaut sauf la mémoire). */
export async function handleAssistantMemoryPut(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, mutate: true, userLimit: { name: 'assistant-write', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const body = await readJson(req, memorySchema, 256);
  if (!body.ok) return body.response;
  return jsonResponse({ memory: await setMemorySettings(deps.prisma, g.ctx.user.id, body.data) });
}

/** DELETE — « oublier mes préférences » : vide la mémoire et sa copie Discord. */
export async function handleAssistantMemoryDelete(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: USE, mutate: true, userLimit: { name: 'assistant-write', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  await clearMemory(deps.prisma, g.ctx.user.id);
  return jsonResponse({ ok: true });
}

/** GET — synthèse des retours (signalements, « réponse utile », questions sans réponse) pour décider des améliorations. Lecture seule. */
export async function handleAssistantInsights(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: REVIEW, userLimit: { name: 'assistant-review', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({
    ...(await assistantInsights(deps.prisma, deps.now(), 30)),
    note: 'Synthèse calculée par règles simples ; aucune correction n’est appliquée automatiquement.',
  });
}
