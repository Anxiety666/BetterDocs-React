import type { Prisma, PrismaClient } from '@robrun/db';
import { converse, type ConverseDeps } from './converse';
import { applyMemory, getMemoryState, memoryOfContext, saveMemory } from './memory';
import { MAX_QUESTION } from './parse';
import { INTENTS, PLAYER_GOALS, type Answer, type AssistantContext, type Intent, type PlayerGoal } from './types';

/**
 * Conversations privées du site (phase 12.1). Chaque fonction reçoit l'identifiant INTERNE du membre connecté et ne lit ni ne modifie
 * jamais la conversation d'un autre : une conversation d'autrui se comporte comme une conversation inexistante (null / 0).
 */
export const ASSISTANT_RETENTION_DAYS = 90;
export const MAX_CONVERSATIONS_PER_USER = 50;
export const MAX_MESSAGES_PER_CONVERSATION = 200;
export const FEEDBACK_REASONS = ['WRONG', 'OUTDATED', 'INCOMPLETE', 'OTHER', 'USEFUL'] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number];
export const FEEDBACK_REASON_LABELS_FR: Record<FeedbackReason, string> = {
  WRONG: 'Information incorrecte',
  OUTDATED: 'Information périmée',
  INCOMPLETE: 'Réponse incomplète',
  OTHER: 'Autre',
  USEFUL: 'Réponse utile',
};

type Db = PrismaClient;
const json = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;

export async function getHistoryPreference(db: Db, userId: string): Promise<boolean> {
  const p = await db.assistantPreference.findUnique({ where: { userId }, select: { saveHistory: true } });
  return p?.saveHistory ?? true;
}
export async function setHistoryPreference(db: Db, userId: string, saveHistory: boolean): Promise<void> {
  await db.assistantPreference.upsert({ where: { userId }, create: { userId, saveHistory }, update: { saveHistory } });
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}
export async function listConversations(db: Db, userId: string, limit = 30): Promise<ConversationSummary[]> {
  const rows = await db.assistantConversation.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    take: Math.min(Math.max(limit, 1), MAX_CONVERSATIONS_PER_USER),
    select: { id: true, title: true, updatedAt: true },
  });
  return rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updatedAt.toISOString() }));
}

export interface StoredMessage {
  id: string;
  role: 'USER' | 'ASSISTANT';
  text: string;
  answer: Answer | null;
  createdAt: string;
}
export async function getConversation(
  db: Db,
  userId: string,
  id: string,
): Promise<{ id: string; title: string; messages: StoredMessage[] } | null> {
  const c = await db.assistantConversation.findFirst({
    where: { id, userId },
    select: { id: true, title: true, messages: { orderBy: { createdAt: 'asc' }, take: MAX_MESSAGES_PER_CONVERSATION } },
  });
  if (!c) return null;
  return {
    id: c.id,
    title: c.title,
    messages: c.messages.map((m) => ({
      id: m.id,
      role: m.role === 'USER' ? 'USER' : 'ASSISTANT',
      text: m.text,
      answer: (m.answer as unknown as Answer | null) ?? null,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function deleteConversation(db: Db, userId: string, id: string): Promise<boolean> {
  const r = await db.assistantConversation.deleteMany({ where: { id, userId } });
  return r.count > 0;
}
/** Renomme SA conversation (titre texte brut, 1–80 caractères, sans balise ni caractère de contrôle). */
export async function renameConversation(db: Db, userId: string, id: string, title: string): Promise<boolean> {
  const clean = title
    .replace(/[<>]/g, ' ')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (clean.length < 1) return false;
  const r = await db.assistantConversation.updateMany({ where: { id, userId }, data: { title: clean } });
  return r.count > 0;
}
export async function deleteAllConversations(db: Db, userId: string): Promise<number> {
  return (await db.assistantConversation.deleteMany({ where: { userId } })).count;
}

/** Purge des conversations inactives depuis plus de 90 jours et des signalements traités depuis plus de 90 jours. */
export async function purgeOldAssistantData(db: Db, now: Date): Promise<{ conversations: number; feedback: number }> {
  const cut = new Date(now.getTime() - ASSISTANT_RETENTION_DAYS * 86_400_000);
  const conversations = (await db.assistantConversation.deleteMany({ where: { updatedAt: { lt: cut } } })).count;
  const feedback = (await db.assistantFeedback.deleteMany({ where: { status: 'HANDLED', handledAt: { lt: cut } } })).count;
  return { conversations, feedback };
}

export interface ConversationTurn {
  /** null quand le membre a désactivé son historique : rien n'est enregistré. */
  conversationId: string | null;
  answer: Answer;
  saved: boolean;
}

const titleOf = (q: string): string => {
  const t = q.replace(/\s+/g, ' ').trim();
  return (t.length > 80 ? `${t.slice(0, 77)}…` : t) || 'Conversation';
};

/**
 * Pose une question dans une conversation du membre. Le contexte temporaire (budget, joueurs…) vient de la conversation enregistrée,
 * ou de `clientContext` quand l'historique est désactivé (le navigateur le garde en mémoire, le serveur ne conserve rien).
 */
export async function askInConversation(
  deps: ConverseDeps,
  userId: string,
  input: { conversationId?: string | null; question: string; clientContext?: AssistantContext; allowLlm?: boolean; sendPrefs?: boolean },
): Promise<ConversationTurn | null> {
  const db = deps.prisma;
  const now = (deps.now ?? (() => new Date()))();
  const question = input.question.replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION);
  const save = await getHistoryPreference(db, userId);
  let conv: { id: string; context: unknown } | null = null;
  if (input.conversationId) {
    conv = await db.assistantConversation.findFirst({ where: { id: input.conversationId, userId }, select: { id: true, context: true } });
    if (!conv) return null;
    const n = await db.assistantMessage.count({ where: { conversationId: conv.id } });
    if (n >= MAX_MESSAGES_PER_CONVERSATION) return null;
  }
  const mem = await getMemoryState(db, userId);
  const ctx = applyMemory(sanitizeContext(conv ? conv.context : input.clientContext), mem.memory);
  const answer = await converse(deps, question, ctx, {
    userKey: `u:${userId}`,
    allowLlm: input.allowLlm ?? false,
    sendPrefs: (input.sendPrefs ?? true) && mem.aiPrefs,
  });
  // Ce que le membre a dit de ses préférences est retenu (s'il a gardé la mémoire activée), indépendamment de l'historique.
  if (mem.memoryOn) await saveMemory(db, userId, memoryOfContext(answer.context));
  if (!save) return { conversationId: null, answer, saved: false };
  await purgeOldAssistantData(db, now);
  if (!conv) {
    const mine = await db.assistantConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      skip: MAX_CONVERSATIONS_PER_USER - 1,
      select: { id: true },
    });
    if (mine.length) await db.assistantConversation.deleteMany({ where: { userId, id: { in: mine.map((m) => m.id) } } });
    conv = await db.assistantConversation.create({
      data: { userId, title: titleOf(question), createdAt: now, updatedAt: now },
      select: { id: true, context: true },
    });
  }
  await db.$transaction([
    db.assistantMessage.create({ data: { conversationId: conv.id, role: 'USER', text: question, createdAt: now } }),
    db.assistantMessage.create({
      data: {
        conversationId: conv.id,
        role: 'ASSISTANT',
        text: answer.summary.slice(0, 4000),
        answer: json(answer),
        createdAt: new Date(now.getTime() + 1),
      },
    }),
    db.assistantConversation.update({ where: { id: conv.id }, data: { context: json(answer.context), updatedAt: now } }),
  ]);
  return { conversationId: conv.id, answer, saved: true };
}

/** Le contexte venant du navigateur est une entrée non fiable : seuls les champs connus, aux bornes valides, sont conservés. */
export function sanitizeContext(raw: unknown): AssistantContext {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: AssistantContext = {};
  if (typeof r.budget === 'number' && Number.isFinite(r.budget) && r.budget >= 1 && r.budget <= 1e12) out.budget = Math.round(r.budget);
  if (typeof r.players === 'number' && Number.isInteger(r.players) && r.players >= 1 && r.players <= 16) out.players = r.players;
  if (r.experience === 'BEGINNER' || r.experience === 'INTERMEDIATE' || r.experience === 'EXPERT') out.experience = r.experience;
  if (r.wipePhase === 'START' || r.wipePhase === 'MID' || r.wipePhase === 'LATE') out.wipePhase = r.wipePhase;
  if (r.range === 'SHORT' || r.range === 'LONG') out.range = r.range;
  if (typeof r.intent === 'string' && /^[A-Z_]{3,20}$/.test(r.intent)) out.intent = r.intent as AssistantContext['intent'];
  if (Array.isArray(r.slugs))
    out.slugs = r.slugs.filter((s): s is string => typeof s === 'string' && /^[a-z0-9][a-z0-9._-]{0,120}$/.test(s)).slice(0, 6);
  // Mémoire conversationnelle : titres et slugs PUBLICS seulement, bornés ; une valeur du navigateur ne peut rien déclencher d'autre
  // qu'une question reformulée vers des fiches publiées.
  const slug = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9][a-z0-9._-]{0,120}$/.test(s);
  const label = (s: unknown, n: number): string | null =>
    typeof s === 'string' && s.trim()
      ? s
          .replace(/[<>]/g, ' ')
          .replace(/\p{Cc}/gu, ' ')
          .trim()
          .slice(0, n)
      : null;
  const intent = (s: unknown): Intent => (typeof s === 'string' && (INTENTS as readonly string[]).includes(s) ? (s as Intent) : 'GENERAL');
  if (r.last && typeof r.last === 'object') {
    const l = r.last as Record<string, unknown>;
    const title = label(l.title, 120);
    if (title)
      out.last = {
        title,
        summary: label(l.summary, 600) ?? '',
        intent: intent(l.intent),
        refs: (Array.isArray(l.refs) ? l.refs : []).slice(0, 4).flatMap((x: unknown) => {
          const r = x as Record<string, unknown> | null;
          const t = label(r?.title, 80);
          return r && slug(r.slug) && t
            ? [
                {
                  slug: r.slug,
                  title: t,
                  kind: label(r.kind, 30) ?? 'FICHE',
                  reliability: label(r.reliability, 30) ?? 'TO_CONFIRM',
                  reliabilityLabel: label(r.reliabilityLabel, 60) ?? '',
                  outdated: r.outdated === true,
                },
              ]
            : [];
        }),
        items: (Array.isArray(l.items) ? l.items : []).slice(0, 8).flatMap((i: unknown) => {
          const it = i as Record<string, unknown> | null;
          const t = label(it?.title, 80);
          return it && slug(it.slug) && t ? [{ slug: it.slug, title: t }] : [];
        }),
      };
  }
  if (Array.isArray(r.topics))
    out.topics = r.topics.slice(0, 5).flatMap((x: unknown) => {
      const t = x as Record<string, unknown> | null;
      const l = label(t?.label, 60);
      return t && l
        ? [{ label: l, slugs: (Array.isArray(t.slugs) ? t.slugs : []).filter(slug).slice(0, 4), intent: intent(t.intent) }]
        : [];
    });
  if (Array.isArray(r.goals))
    out.goals = r.goals.filter((g): g is PlayerGoal => (PLAYER_GOALS as readonly string[]).includes(g as string)).slice(0, 4);
  if (Array.isArray(r.equipment)) out.equipment = r.equipment.flatMap((e: unknown) => label(e, 40) ?? []).slice(0, 8);
  return out;
}

// ───────────────────────────── signalements

export interface FeedbackInput {
  reason: FeedbackReason;
  comment?: string | null;
  /** Message de l'assistant (enregistré) : la question et la réponse sont alors relues côté serveur. */
  messageId?: string;
  /** Sinon (historique désactivé) : copie fournie par le navigateur, bornée. */
  question?: string;
  answerTitle?: string;
  answerText?: string;
  slugs?: string[];
}
export async function submitFeedback(db: Db, userId: string, i: FeedbackInput): Promise<{ id: string } | null> {
  let question = (i.question ?? '').slice(0, MAX_QUESTION);
  let answerTitle = (i.answerTitle ?? '').slice(0, 200);
  let answerText = (i.answerText ?? '').slice(0, 1500);
  let slugs = (i.slugs ?? []).filter((s) => /^[a-z0-9][a-z0-9._-]{0,120}$/.test(s)).slice(0, 10);
  if (i.messageId) {
    const m = await db.assistantMessage.findFirst({
      where: { id: i.messageId, role: 'ASSISTANT', conversation: { userId } },
      select: { text: true, answer: true, conversationId: true, createdAt: true },
    });
    if (!m) return null;
    const prev = await db.assistantMessage.findFirst({
      where: { conversationId: m.conversationId, role: 'USER', createdAt: { lt: m.createdAt } },
      orderBy: { createdAt: 'desc' },
      select: { text: true },
    });
    const a = m.answer as unknown as Answer | null;
    question = (prev?.text ?? question).slice(0, MAX_QUESTION);
    answerTitle = (a?.title ?? answerTitle).slice(0, 200);
    answerText = m.text.slice(0, 1500);
    slugs = (a?.sources ?? []).map((s) => s.slug).slice(0, 10);
  }
  if (!question) return null;
  if (i.reason === 'USEFUL') {
    // Évaluation positive : une seule par membre et par réponse, aucun commentaire, jamais relue comme un signalement.
    const dup = await db.assistantFeedback.findFirst({ where: { userId, status: 'USEFUL', question, answerTitle }, select: { id: true } });
    if (dup) return dup;
    return db.assistantFeedback.create({
      data: { userId, question, answerTitle, answerText: '', slugs, reason: 'USEFUL', comment: null, status: 'USEFUL' },
      select: { id: true },
    });
  }
  const open = await db.assistantFeedback.count({ where: { userId, status: 'OPEN' } });
  if (open >= 20) return null;
  const row = await db.assistantFeedback.create({
    data: { userId, question, answerTitle, answerText, slugs, reason: i.reason, comment: i.comment?.slice(0, 500) ?? null },
    select: { id: true },
  });
  return row;
}

export interface FeedbackItem {
  id: string;
  question: string;
  answerTitle: string;
  answerText: string;
  slugs: string[];
  reason: FeedbackReason;
  comment: string | null;
  status: 'OPEN' | 'HANDLED';
  createdAt: string;
}
/** Vue des éditeurs : jamais l'identité de l'auteur du signalement. */
export async function listFeedback(db: Db, status: 'OPEN' | 'HANDLED', limit = 50): Promise<FeedbackItem[]> {
  const rows = await db.assistantFeedback.findMany({
    where: { status },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 100),
  });
  return rows.map((r) => ({
    id: r.id,
    question: r.question,
    answerTitle: r.answerTitle,
    answerText: r.answerText,
    slugs: r.slugs,
    reason: r.reason as FeedbackReason,
    comment: r.comment,
    status: r.status === 'HANDLED' ? 'HANDLED' : 'OPEN',
    createdAt: r.createdAt.toISOString(),
  }));
}
export async function handleFeedback(db: Db, id: string, handlerUserId: string, now: Date): Promise<boolean> {
  const r = await db.assistantFeedback.updateMany({
    where: { id, status: 'OPEN' },
    data: { status: 'HANDLED', handledById: handlerUserId, handledAt: now },
  });
  return r.count > 0;
}

// ───────────────────────────── retours exploitables par l'administration (aucun apprentissage automatique)

export interface AssistantInsights {
  days: number;
  reported: number;
  useful: number;
  byReason: Record<string, number>;
  /** Fiches les plus signalées, avec le nombre d'évaluations « utile » pour comparaison. */
  topReportedSources: { slug: string; reported: number; useful: number }[];
  topReportedQuestions: { question: string; count: number }[];
  topUnansweredQuestions: { question: string; count: number }[];
  /** Pistes d'amélioration calculées par règles simples et lisibles : l'administrateur décide, rien n'est modifié automatiquement. */
  priorities: string[];
}

const topCounts = (items: string[], n: number): { label: string; count: number }[] => {
  const m = new Map<string, number>();
  for (const it of items) m.set(it, (m.get(it) ?? 0) + 1);
  return [...m]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, n);
};

/** Synthèse des retours des membres (identité jamais lue) et des questions restées sans réponse. Lecture seule. */
export async function assistantInsights(db: Db, now: Date, days = 30): Promise<AssistantInsights> {
  const from = new Date(now.getTime() - days * 86_400_000);
  const [rows, unanswered] = await Promise.all([
    db.assistantFeedback.findMany({ where: { createdAt: { gte: from } }, select: { reason: true, question: true, slugs: true } }),
    db.assistantQuestionLog.findMany({
      where: { createdAt: { gte: from }, status: 'NO_ANSWER', question: { not: null } },
      select: { question: true },
      take: 2000,
    }),
  ]);
  const bad = rows.filter((r) => r.reason !== 'USEFUL');
  const good = rows.filter((r) => r.reason === 'USEFUL');
  const usefulBySlug = new Map<string, number>();
  for (const r of good) for (const sl of r.slugs) usefulBySlug.set(sl, (usefulBySlug.get(sl) ?? 0) + 1);
  const topReportedSources = topCounts(
    bad.flatMap((r) => r.slugs),
    10,
  ).map((t) => ({ slug: t.label, reported: t.count, useful: usefulBySlug.get(t.label) ?? 0 }));
  const topReportedQuestions = topCounts(
    bad.map((r) => r.question.toLowerCase().slice(0, 160)),
    10,
  ).map((t) => ({ question: t.label, count: t.count }));
  const topUnansweredQuestions = topCounts(
    unanswered.flatMap((r) => (r.question ? [r.question.toLowerCase().slice(0, 160)] : [])),
    10,
  ).map((t) => ({ question: t.label, count: t.count }));
  const byReason: Record<string, number> = {};
  for (const r of rows) byReason[r.reason] = (byReason[r.reason] ?? 0) + 1;
  const priorities: string[] = [];
  for (const s of topReportedSources.slice(0, 3))
    if (s.reported > s.useful)
      priorities.push(`Relire la fiche « ${s.slug} » : ${s.reported} signalement(s) pour ${s.useful} évaluation(s) utile(s).`);
  for (const q of topUnansweredQuestions.slice(0, 3))
    if (q.count >= 2) priorities.push(`Question restée sans réponse (${q.count} fois) : « ${q.question} » — une fiche manque peut-être.`);
  if (byReason.OUTDATED)
    priorities.push(`${byReason.OUTDATED} réponse(s) jugée(s) périmée(s) : vérifier la veille (LIVE) et les dates de vérification.`);
  return {
    days,
    reported: bad.length,
    useful: good.length,
    byReason,
    topReportedSources,
    topReportedQuestions,
    topUnansweredQuestions,
    priorities,
  };
}
