import type { PrismaClient } from '@robrun/db';
import { rateLimit } from '../rate-limit';
import { guardQuestion } from './guard';
import { askAssistant, type EngineDeps } from './engine';
import { MAX_QUESTION } from './parse';
import type { Answer, AssistantContext } from './types';

/**
 * Administration de ZOBIUM INTELLIGENCE (phase 12.2) : réglages (activation par canal, limites d'usage), journal des questions SANS
 * identifiant de membre, statistiques, questions sans réponse, couverture de l'encyclopédie et test manuel.
 *
 * Confidentialité : le texte d'une question n'est conservé que lorsque l'assistant n'a pas pu répondre de façon fiable (pour enrichir
 * l'encyclopédie) ; il est borné, nettoyé (liens, mentions, identifiants numériques longs) et purgé au bout de 30 jours.
 */
export const QUESTION_LOG_RETENTION_DAYS = 30;
export type AssistantChannel = 'WEB' | 'DISCORD';
type Db = PrismaClient;

export interface AssistantSettingsView {
  siteEnabled: boolean;
  discordEnabled: boolean;
  perMinute: number;
  perDay: number;
  logUnanswered: boolean;
}
export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettingsView = {
  siteEnabled: true,
  discordEnabled: true,
  perMinute: 20,
  perDay: 300,
  logUnanswered: true,
};
export const LIMITS = { perMinute: { min: 1, max: 120 }, perDay: { min: 10, max: 5000 } } as const;

const g = globalThis as unknown as { __robrunAssistantSettings?: { at: number; value: AssistantSettingsView } };
const CACHE_MS = 5_000;
/** Réservé aux tests : oublie le cache des réglages. */
export function resetAssistantSettingsCache(): void {
  g.__robrunAssistantSettings = undefined;
}

export async function getAssistantSettings(db: Db, now: Date = new Date()): Promise<AssistantSettingsView> {
  const hit = g.__robrunAssistantSettings;
  if (hit && now.getTime() - hit.at < CACHE_MS && now.getTime() >= hit.at) return hit.value;
  const row = await db.assistantSettings.findUnique({ where: { id: 'default' } });
  const value: AssistantSettingsView = row
    ? {
        siteEnabled: row.siteEnabled,
        discordEnabled: row.discordEnabled,
        perMinute: row.perMinute,
        perDay: row.perDay,
        logUnanswered: row.logUnanswered,
      }
    : DEFAULT_ASSISTANT_SETTINGS;
  g.__robrunAssistantSettings = { at: now.getTime(), value };
  return value;
}

export type AssistantSettingsPatch = Partial<AssistantSettingsView>;
/** Valide un changement de réglages ; retourne un message d'erreur ou null. */
export function validateAssistantSettings(p: AssistantSettingsPatch): string | null {
  const int = (v: number | undefined, r: { min: number; max: number }) =>
    v === undefined || (Number.isInteger(v) && v >= r.min && v <= r.max);
  if (!int(p.perMinute, LIMITS.perMinute)) return `Limite par minute : entre ${LIMITS.perMinute.min} et ${LIMITS.perMinute.max}.`;
  if (!int(p.perDay, LIMITS.perDay)) return `Limite par jour : entre ${LIMITS.perDay.min} et ${LIMITS.perDay.max}.`;
  return null;
}
export async function saveAssistantSettings(db: Db, patch: AssistantSettingsPatch): Promise<AssistantSettingsView> {
  const data = {
    ...(patch.siteEnabled !== undefined ? { siteEnabled: patch.siteEnabled } : {}),
    ...(patch.discordEnabled !== undefined ? { discordEnabled: patch.discordEnabled } : {}),
    ...(patch.perMinute !== undefined ? { perMinute: patch.perMinute } : {}),
    ...(patch.perDay !== undefined ? { perDay: patch.perDay } : {}),
    ...(patch.logUnanswered !== undefined ? { logUnanswered: patch.logUnanswered } : {}),
  };
  await db.assistantSettings.upsert({ where: { id: 'default' }, create: { id: 'default', ...data }, update: data });
  resetAssistantSettingsCache();
  return getAssistantSettings(db);
}

export type UseVerdict =
  { ok: true } | { ok: false; reason: 'DISABLED' | 'RATE_MINUTE' | 'RATE_DAY'; message: string; retryAfterSeconds: number };

/**
 * Contrôle d'usage AVANT de répondre : canal activé et limites par membre (minute et jour) configurées par les administrateurs.
 * La clé de limitation est l'identifiant du membre (jamais enregistrée dans le journal des questions).
 */
export async function checkAssistantUse(
  deps: { prisma: Db; now?: () => Date },
  channel: AssistantChannel,
  userKey: string,
): Promise<UseVerdict> {
  const now = deps.now ?? (() => new Date());
  const s = await getAssistantSettings(deps.prisma, now());
  if (channel === 'WEB' ? !s.siteEnabled : !s.discordEnabled) {
    return {
      ok: false,
      reason: 'DISABLED',
      message: 'L’assistant ZOBIUM INTELLIGENCE est désactivé pour le moment par les administrateurs.',
      retryAfterSeconds: 0,
    };
  }
  const rl = { prisma: deps.prisma, now };
  const minute = await rateLimit(rl, `assistant:${channel}:${userKey}:m`, s.perMinute, 60_000);
  if (!minute.allowed) {
    return {
      ok: false,
      reason: 'RATE_MINUTE',
      message: 'Trop de questions en peu de temps : patientez un instant.',
      retryAfterSeconds: minute.retryAfterSeconds,
    };
  }
  const day = await rateLimit(rl, `assistant:${channel}:${userKey}:d`, s.perDay, 86_400_000);
  if (!day.allowed) {
    return {
      ok: false,
      reason: 'RATE_DAY',
      message: 'Limite quotidienne de questions atteinte : revenez demain.',
      retryAfterSeconds: day.retryAfterSeconds,
    };
  }
  return { ok: true };
}

/** Nettoie un texte avant conservation : ni lien, ni mention, ni identifiant numérique long, longueur bornée. */
export function scrubQuestion(text: string): string {
  return text
    .replace(/https?:\/\/\S+/giu, '[lien]')
    .replace(/<[@#&!]*\d+>/gu, '[mention]')
    .replace(/@\S+/gu, '[mention]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/gu, '[adresse]')
    .replace(/\b(?:token|mot de passe|password|passwd|secret|cle|key)\s*[:=]?\s*\S+/giu, '[secret]')
    .replace(/[A-Za-z0-9_\-.]{20,}/gu, '[chaine]')
    .replace(/\d{6,}/gu, '[nombre]')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 200);
}

/** Enregistre une question traitée. Ne lève jamais : un journal indisponible ne doit pas empêcher de répondre. */
export async function recordQuestion(
  db: Db,
  input: { channel: AssistantChannel | 'TEST'; question: string; answer: Answer | null; latencyMs: number },
  now: Date = new Date(),
): Promise<void> {
  try {
    const s = await getAssistantSettings(db, now);
    const a = input.answer;
    const status = a ? a.status : 'LIMITED';
    const keepText =
      s.logUnanswered && input.channel !== 'TEST' && a !== null && a.status !== 'ANSWER' && guardQuestion(input.question) === null;
    await db.assistantQuestionLog.create({
      data: {
        createdAt: now,
        channel: input.channel,
        status,
        intent: a?.intent ?? 'GENERAL',
        confidence: a?.confidence ?? 'LOW',
        sources: a?.sources.length ?? 0,
        latencyMs: Math.min(Math.max(Math.round(input.latencyMs), 0), 600_000),
        question: keepText ? scrubQuestion(input.question.slice(0, MAX_QUESTION)) : null,
      },
    });
    if (Math.random() < 0.02) await purgeQuestionLog(db, now);
  } catch {
    // Journal indisponible : sans conséquence pour le membre.
  }
}

export async function purgeQuestionLog(db: Db, now: Date): Promise<number> {
  const cut = new Date(now.getTime() - QUESTION_LOG_RETENTION_DAYS * 86_400_000);
  return (await db.assistantQuestionLog.deleteMany({ where: { createdAt: { lt: cut } } })).count;
}

// ───────────────────────────── statistiques

export interface AssistantStats {
  days: number;
  total: number;
  byStatus: Record<string, number>;
  byChannel: Record<string, number>;
  byIntent: { intent: string; count: number }[];
  noAnswerRate: number | null;
  meanLatencyMs: number | null;
  p95LatencyMs: number | null;
  feedbackOpen: number;
  feedbackTotal: number;
}
export async function assistantStats(db: Db, days: number, now: Date = new Date()): Promise<AssistantStats> {
  await purgeQuestionLog(db, now).catch(() => 0);
  const d = Math.min(Math.max(Math.floor(days), 1), 90);
  const since = new Date(now.getTime() - d * 86_400_000);
  const where = { createdAt: { gte: since }, channel: { not: 'TEST' } };
  const [status, channel, intent, lat, feedbackOpen, feedbackTotal] = await Promise.all([
    db.assistantQuestionLog.groupBy({ by: ['status'], where, _count: { _all: true } }),
    db.assistantQuestionLog.groupBy({ by: ['channel'], where, _count: { _all: true } }),
    db.assistantQuestionLog.groupBy({ by: ['intent'], where, _count: { _all: true }, orderBy: { _count: { intent: 'desc' } }, take: 8 }),
    db.assistantQuestionLog.findMany({ where: { ...where, status: { not: 'LIMITED' } }, select: { latencyMs: true }, take: 20_000 }),
    db.assistantFeedback.count({ where: { status: 'OPEN' } }),
    db.assistantFeedback.count({ where: { createdAt: { gte: since } } }),
  ]);
  const byStatus = Object.fromEntries(status.map((r) => [r.status, r._count._all]));
  const total = Object.values(byStatus).reduce((n, v) => n + v, 0);
  const answered = (byStatus.ANSWER ?? 0) + (byStatus.NO_ANSWER ?? 0) + (byStatus.CLARIFY ?? 0);
  const sorted = lat.map((r) => r.latencyMs).sort((a, b) => a - b);
  return {
    days: d,
    total,
    byStatus,
    byChannel: Object.fromEntries(channel.map((r) => [r.channel, r._count._all])),
    byIntent: intent.map((r) => ({ intent: r.intent, count: r._count._all })),
    noAnswerRate: answered > 0 ? Math.round(((byStatus.NO_ANSWER ?? 0) / answered) * 1000) / 10 : null,
    meanLatencyMs: sorted.length ? Math.round(sorted.reduce((n, v) => n + v, 0) / sorted.length) : null,
    p95LatencyMs: sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]! : null,
    feedbackOpen,
    feedbackTotal,
  };
}

export interface UnansweredItem {
  question: string;
  count: number;
  status: string;
  intent: string;
  lastAt: string;
}
/** Questions auxquelles l'assistant n'a pas su répondre (regroupées par texte nettoyé), les plus fréquentes d'abord. */
export async function listUnanswered(db: Db, days: number, limit = 50, now: Date = new Date()): Promise<UnansweredItem[]> {
  const since = new Date(now.getTime() - Math.min(Math.max(Math.floor(days), 1), 90) * 86_400_000);
  const rows = await db.assistantQuestionLog.findMany({
    where: { createdAt: { gte: since }, status: { in: ['NO_ANSWER', 'CLARIFY'] }, question: { not: null } },
    orderBy: { createdAt: 'desc' },
    take: 2000,
    select: { question: true, status: true, intent: true, createdAt: true },
  });
  const groups = new Map<string, UnansweredItem>();
  for (const r of rows) {
    const q = r.question ?? '';
    const key = q.toLowerCase();
    const g2 = groups.get(key);
    if (g2) g2.count += 1;
    else groups.set(key, { question: q, count: 1, status: r.status, intent: r.intent, lastAt: r.createdAt.toISOString() });
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt))
    .slice(0, Math.min(Math.max(limit, 1), 100));
}

export interface CoverageRow {
  kind: string;
  published: number;
  toConfirm: number;
  outdated: number;
  withoutSummary: number;
}
/** Couverture de l'encyclopédie par type de fiche : repère les catégories peu documentées ou à reconfirmer. */
export async function knowledgeCoverage(db: Db): Promise<CoverageRow[]> {
  const rows = await db.knowledgeEntry.groupBy({ by: ['kind', 'reliability'], where: { status: 'PUBLISHED' }, _count: { _all: true } });
  const empty = await db.knowledgeEntry.groupBy({ by: ['kind'], where: { status: 'PUBLISHED', summary: '' }, _count: { _all: true } });
  const out = new Map<string, CoverageRow>();
  for (const r of rows) {
    const c = out.get(r.kind) ?? { kind: r.kind, published: 0, toConfirm: 0, outdated: 0, withoutSummary: 0 };
    c.published += r._count._all;
    if (r.reliability === 'TO_CONFIRM') c.toConfirm += r._count._all;
    if (r.reliability === 'OUTDATED') c.outdated += r._count._all;
    out.set(r.kind, c);
  }
  for (const r of empty) {
    const c = out.get(r.kind);
    if (c) c.withoutSummary = r._count._all;
  }
  return [...out.values()].sort((a, b) => a.published - b.published);
}

// ───────────────────────────── test manuel

export interface ManualTestResult {
  answer: Answer;
  latencyMs: number;
  /** Fiches ouvrables pour corriger ou enrichir la réponse. */
  slugs: string[];
}
/** Pose une question comme un membre, sans conversation ni limite : sert aux éditeurs à vérifier ou à reproduire une réponse. */
export async function testAssistantQuestion(deps: EngineDeps, question: string, ctx: AssistantContext = {}): Promise<ManualTestResult> {
  const start = Date.now();
  const answer = await askAssistant(deps, question.replace(/\s+/gu, ' ').trim().slice(0, MAX_QUESTION), ctx);
  const latencyMs = Date.now() - start;
  await recordQuestion(deps.prisma, { channel: 'TEST', question, answer, latencyMs }, (deps.now ?? (() => new Date()))());
  return { answer, latencyMs, slugs: answer.sources.map((s) => s.slug) };
}
