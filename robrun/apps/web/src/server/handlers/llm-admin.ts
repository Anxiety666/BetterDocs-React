import 'server-only';
import {
  LLM_MODES,
  LLM_PRESETS,
  createPrismaUsageStore,
  dayKey,
  loadLlmSettings,
  monthStartKey,
  normalizeLlmSettings,
  saveLlmSettings,
  writeAudit,
  type LlmSettingsData,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { guardApi, jsonResponse } from '../guard';
import { getWebLlm } from '../llm';
import { readJson } from './http';

/**
 * Centre d'administration de la couche LLM (phase 13.2.1). Lecture : `wiki.edit`. Écriture et arrêt/reprise : `wiki.manage` ET
 * `settings.manage` (recalculés à chaque requête). Les clés d'API ne sont JAMAIS lues ni écrites ici : seul leur état (présente / absente)
 * est affiché. Tout est désactivé par défaut ; aucune fonction payante sans `allowPaid` ET plafond mensuel > 0.
 */
const READ = ['wiki.edit'] as const;
const WRITE = ['wiki.manage', 'settings.manage'] as const;
const lim = { name: 'llm-admin', limit: 60, windowMs: 60_000 };

const provSchema = z
  .object({
    enabled: z.boolean(),
    model: z.string().max(120),
    allowPaid: z.boolean(),
    dailyRequests: z.number(),
    monthlyRequests: z.number(),
    dailyTokens: z.number(),
    monthlyTokens: z.number(),
    monthlyBudgetMicros: z.number(),
    priceInPerM: z.number(),
    priceOutPerM: z.number(),
    timeoutMs: z.number(),
  })
  .partial()
  .strict();
const settingsSchema = z
  .object({
    enabled: z.boolean(),
    mode: z.enum(['economique', 'equilibre', 'qualite', 'sans_ia']),
    order: z.array(z.string().max(30)).max(10),
    providers: z.record(z.string().max(30), provSchema),
    perUserPerMinute: z.number(),
    perUserPerDay: z.number(),
    globalMonthlyBudgetMicros: z.number(),
    cacheTtlSeconds: z.number(),
    cacheSize: z.number(),
    maxInputChars: z.number(),
    maxOutputTokens: z.number(),
    sendPreferences: z.boolean(),
    confirmation: z.string().max(60),
  })
  .partial()
  .strict();

/** Phrase à recopier pour valider un changement sensible (anti-clic réflexe). */
export const LLM_CONFIRM_PHRASE = 'AUTORISER LA DEPENSE';

/**
 * Changements sensibles : ils peuvent engager une dépense, envoyer des données à un fournisseur externe ou fausser le calcul du
 * plafond. Ils exigent un administrateur principal (vérifié en direct), une confirmation explicite et sont audités sous un nom distinct.
 */
export function sensitiveChanges(before: LlmSettingsData, after: LlmSettingsData): { all: string[]; spend: string[] } {
  const all: string[] = [];
  const spend: string[] = [];
  const mark = (label: string, isSpend: boolean) => {
    all.push(label);
    if (isSpend) spend.push(label);
  };
  if (after.enabled && !before.enabled) mark('activation_globale', false);
  if (after.sendPreferences && !before.sendPreferences) mark('envoi_preferences', false);
  if (after.globalMonthlyBudgetMicros > before.globalMonthlyBudgetMicros) mark('plafond_global', true);
  for (const [id, a] of Object.entries(after.providers)) {
    const b = before.providers[id];
    if (!b) continue;
    const paid = LLM_PRESETS[id]?.paid ?? false;
    if (a.enabled && !b.enabled) mark(`${id}:activation`, false);
    if (a.allowPaid && !b.allowPaid) mark(`${id}:paiement_autorise`, true);
    if (a.monthlyBudgetMicros > b.monthlyBudgetMicros) mark(`${id}:plafond`, true);
    if (a.priceInPerM !== b.priceInPerM || a.priceOutPerM !== b.priceOutPerM) mark(`${id}:tarif`, true);
    if (a.model !== b.model && (paid || a.allowPaid)) mark(`${id}:modele`, true);
    if (
      paid &&
      (a.dailyRequests > b.dailyRequests ||
        a.monthlyRequests > b.monthlyRequests ||
        a.dailyTokens > b.dailyTokens ||
        a.monthlyTokens > b.monthlyTokens)
    )
      mark(`${id}:quotas`, true);
  }
  return { all, spend };
}

/** GET — état complet : réglages, fournisseurs (clé présente ou non), circuits, consommation, coûts estimés, modes. */
export async function handleLlmAdminOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: READ, userLimit: lim });
  if (!g.ok) return g.response;
  const llm = getWebLlm(deps);
  const store = createPrismaUsageStore(deps.prisma);
  const now = deps.now();
  const today = dayKey(now);
  const month = monthStartKey(now);
  const [settings, rows, monthTotals, todayTotals, flagged, unresolved] = await Promise.all([
    loadLlmSettings(deps.prisma),
    store.rows(dayKey(new Date(now.getTime() - 29 * 86_400_000)), today),
    store.totals(null, month, today),
    store.totals(null, today, today),
    deps.prisma.assistantFeedback.count({ where: { status: 'OPEN' } }),
    deps.prisma.assistantQuestionLog.count({ where: { status: 'NO_ANSWER' } }),
  ]);
  const status = new Map(llm.gateway.status().map((s) => [s.id, s]));
  const providers = await Promise.all(
    Object.values(LLM_PRESETS).map(async (p) => {
      const s = settings.providers[p.id];
      const st = status.get(p.id);
      return {
        id: p.id,
        label: p.label,
        paid: p.paid,
        host: p.host,
        note: p.note,
        presetModel: p.defaultModel,
        freeDailyRequests: p.freeDailyRequests ?? null,
        keyPresent: p.id === 'simulated' ? llm.env.providers.has('simulated') : (llm.env.keyPresent[p.id] ?? false),
        loaded: llm.env.providers.has(p.id),
        settings: s,
        circuitOpenUntil: st?.circuitOpenUntil ?? null,
        consecutiveFailures: st?.consecutiveFailures ?? 0,
        month: await store.totals(p.id, month, today),
        today: await store.totals(p.id, today, today),
      };
    }),
  );
  return jsonResponse({
    settings,
    modes: Object.values(LLM_MODES),
    providers,
    envAllowed: llm.env.envAllowed,
    stopped: llm.gateway.isStopped(),
    usage: { month: monthTotals, today: todayTotals, daily: rows },
    quality: { openFlags: flagged, unresolvedQuestions: unresolved },
    note: 'Les coûts sont des ESTIMATIONS calculées avec la grille déclarée ; la facture du fournisseur fait foi. Aucune clé d’API n’est affichée.',
  });
}

/** PUT — modifie les réglages (fusion partielle, validation et bornes par `normalizeLlmSettings`). */
export async function handleLlmAdminSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: WRITE, mutate: true, fresh: true, userLimit: lim });
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsSchema, 8192);
  if (!body.ok) return body.response;
  const before = await loadLlmSettings(deps.prisma);
  const { providers: patch, confirmation, ...top } = body.data;
  const merged = normalizeLlmSettings({
    ...before,
    ...top,
    providers: Object.fromEntries(Object.entries(before.providers).map(([id, cur]) => [id, { ...cur, ...(patch?.[id] ?? {}) }])),
  });
  const changes = sensitiveChanges(before, merged);
  if (changes.all.length) {
    // Un seul administrateur principal suffit (pas de second validateur), mais jamais sans droit vérifié EN DIRECT ni confirmation explicite.
    if (!g.ctx.isOwner) {
      await writeAudit(deps.prisma, {
        category: 'SYSTEM',
        action: 'llm.settings_blocked',
        actorDiscordId: g.ctx.user.discordId,
        actorName: g.ctx.user.username,
        targetType: 'LlmSettings',
        targetId: 'default',
        details: { reason: 'administrateur_principal_requis', changes: changes.all },
        ip: g.ip,
      });
      return jsonResponse({ erreur: 'administrateur_principal_requis', changes: changes.all }, 403);
    }
    if (confirmation !== LLM_CONFIRM_PHRASE) {
      return jsonResponse({ erreur: 'confirmation_requise', changes: changes.all, spend: changes.spend, phrase: LLM_CONFIRM_PHRASE }, 409);
    }
  }
  // Réglages et journal dans UNE transaction : pas de changement sans trace.
  const saved = await deps.prisma.$transaction(async (tx) => {
    const out = await saveLlmSettings(tx, merged);
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: changes.spend.length
        ? 'llm.settings_spend_changed'
        : changes.all.length
          ? 'llm.settings_sensitive_changed'
          : 'llm.settings_updated',
      actorDiscordId: g.ctx.user.discordId,
      actorName: g.ctx.user.username,
      targetType: 'LlmSettings',
      targetId: 'default',
      details: { fields: Object.keys(top), providers: Object.keys(patch ?? {}), sensitive: changes.all, spend: changes.spend },
      ip: g.ip,
    });
    return out;
  });
  return jsonResponse({ settings: saved });
}

/** POST — ARRÊT GÉNÉRAL immédiat : interrompt les appels en cours, bloque les suivants et désactive durablement (base). */
export async function handleLlmAdminStop(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: WRITE, mutate: true, fresh: true, userLimit: lim });
  if (!g.ok) return g.response;
  const llm = getWebLlm(deps);
  llm.gateway.stopAll();
  const cur = await loadLlmSettings(deps.prisma);
  await saveLlmSettings(deps.prisma, { ...cur, enabled: false });
  await writeAudit(deps.prisma, {
    category: 'SYSTEM',
    action: 'llm.stopped',
    actorDiscordId: g.ctx.user.discordId,
    actorName: g.ctx.user.username,
    targetType: 'LlmSettings',
    targetId: 'default',
    ip: g.ip,
  });
  return jsonResponse({ stopped: true });
}

/** POST — lève l'arrêt du processus. Ne réactive PAS les appels : `enabled` reste à décider dans les réglages. */
export async function handleLlmAdminResume(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: WRITE, mutate: true, fresh: true, userLimit: lim });
  if (!g.ok) return g.response;
  getWebLlm(deps).gateway.resume();
  await writeAudit(deps.prisma, {
    category: 'SYSTEM',
    action: 'llm.resumed',
    actorDiscordId: g.ctx.user.discordId,
    actorName: g.ctx.user.username,
    targetType: 'LlmSettings',
    targetId: 'default',
    ip: g.ip,
  });
  return jsonResponse({ stopped: false });
}
