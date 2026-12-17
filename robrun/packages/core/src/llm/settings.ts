import type { Prisma, PrismaClient } from '@robrun/db';
import type { LlmProviderSettings, LlmSettingsData } from './types';
import { LLM_PRESETS } from './presets';

/** Tout est DÉSACTIVÉ par défaut : aucun appel, aucune dépense, tant qu'un administrateur n'a pas choisi. */
export function defaultProviderSettings(id: string): LlmProviderSettings {
  const p = LLM_PRESETS[id];
  return {
    enabled: false,
    model: p?.defaultModel ?? '',
    allowPaid: false,
    dailyRequests: p?.freeDailyRequests ? Math.floor(p.freeDailyRequests * 0.8) : 0,
    monthlyRequests: p?.freeDailyRequests ? Math.floor(p.freeDailyRequests * 0.8 * 30) : 0,
    dailyTokens: 0,
    monthlyTokens: 0,
    monthlyBudgetMicros: 0,
    priceInPerM: p?.priceInPerM ?? 0,
    priceOutPerM: p?.priceOutPerM ?? 0,
    timeoutMs: 15_000,
  };
}

export function defaultLlmSettings(): LlmSettingsData {
  const providers: Record<string, LlmProviderSettings> = {};
  for (const id of Object.keys(LLM_PRESETS)) providers[id] = defaultProviderSettings(id);
  return {
    enabled: false,
    mode: 'equilibre',
    order: ['cloudflare', 'groq'],
    providers,
    perUserPerMinute: 4,
    perUserPerDay: 40,
    globalMonthlyBudgetMicros: 0,
    cacheTtlSeconds: 3600,
    cacheSize: 200,
    maxInputChars: 4000,
    maxOutputTokens: 700,
    sendPreferences: false,
  };
}

const num = (v: unknown, min: number, max: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : d;
const flt = (v: unknown, min: number, max: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reconstruit des réglages VALIDES depuis n'importe quelle valeur stockée ou reçue : bornes, types, identifiants connus seulement. */
export function normalizeLlmSettings(raw: unknown): LlmSettingsData {
  const d = defaultLlmSettings();
  if (!isRec(raw)) return d;
  const providers: Record<string, LlmProviderSettings> = {};
  const rp = isRec(raw.providers) ? raw.providers : {};
  for (const id of Object.keys(LLM_PRESETS)) {
    const base = defaultProviderSettings(id);
    const r = rp[id];
    if (!isRec(r)) {
      providers[id] = base;
      continue;
    }
    const model = typeof r.model === 'string' && /^[A-Za-z0-9@/._:-]{1,120}$/.test(r.model) ? r.model : base.model;
    providers[id] = {
      enabled: bool(r.enabled, base.enabled),
      model,
      allowPaid: bool(r.allowPaid, false),
      dailyRequests: num(r.dailyRequests, 0, 1_000_000, base.dailyRequests),
      monthlyRequests: num(r.monthlyRequests, 0, 30_000_000, base.monthlyRequests),
      dailyTokens: num(r.dailyTokens, 0, 1_000_000_000, base.dailyTokens),
      monthlyTokens: num(r.monthlyTokens, 0, 30_000_000_000, base.monthlyTokens),
      monthlyBudgetMicros: num(r.monthlyBudgetMicros, 0, 10_000_000_000, base.monthlyBudgetMicros),
      priceInPerM: flt(r.priceInPerM, 0, 1000, base.priceInPerM),
      priceOutPerM: flt(r.priceOutPerM, 0, 1000, base.priceOutPerM),
      timeoutMs: num(r.timeoutMs, 1000, 60_000, base.timeoutMs),
    };
  }
  const order = Array.isArray(raw.order)
    ? [...new Set(raw.order.filter((x): x is string => typeof x === 'string' && x in LLM_PRESETS))]
    : d.order;
  return {
    enabled: bool(raw.enabled, false),
    mode: raw.mode === 'economique' || raw.mode === 'qualite' || raw.mode === 'sans_ia' ? raw.mode : 'equilibre',
    order,
    providers,
    perUserPerMinute: num(raw.perUserPerMinute, 1, 60, d.perUserPerMinute),
    perUserPerDay: num(raw.perUserPerDay, 1, 1000, d.perUserPerDay),
    globalMonthlyBudgetMicros: num(raw.globalMonthlyBudgetMicros, 0, 10_000_000_000, 0),
    cacheTtlSeconds: num(raw.cacheTtlSeconds, 0, 86_400, d.cacheTtlSeconds),
    cacheSize: num(raw.cacheSize, 0, 2000, d.cacheSize),
    maxInputChars: num(raw.maxInputChars, 200, 20_000, d.maxInputChars),
    maxOutputTokens: num(raw.maxOutputTokens, 50, 4000, d.maxOutputTokens),
    sendPreferences: bool(raw.sendPreferences, false),
  };
}

/** Lit les réglages (ligne unique). Aucune clé d'API ici : elles ne vivent que dans l'environnement du serveur. */
export async function loadLlmSettings(prisma: PrismaClient): Promise<LlmSettingsData> {
  const row = await prisma.llmSettings.findUnique({ where: { id: 'default' } });
  if (!row) return defaultLlmSettings();
  const cfg = isRec(row.config) ? row.config : {};
  return normalizeLlmSettings({ ...cfg, enabled: row.enabled });
}

export async function saveLlmSettings(prisma: PrismaClient, data: LlmSettingsData): Promise<LlmSettingsData> {
  const clean = normalizeLlmSettings(data);
  const { enabled, ...rest } = clean;
  const config = JSON.parse(JSON.stringify(rest)) as Prisma.InputJsonObject;
  await prisma.llmSettings.upsert({
    where: { id: 'default' },
    create: { id: 'default', enabled, config },
    update: { enabled, config },
  });
  return clean;
}
