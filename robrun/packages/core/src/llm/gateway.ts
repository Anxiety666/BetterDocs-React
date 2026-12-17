import { createHash } from 'node:crypto';
import { dayKey, monthStartKey, type UsageStore } from './usage';
import { redact } from './redact';
import {
  LlmProviderError,
  type LlmMessage,
  type LlmOutcome,
  type LlmProvider,
  type LlmProviderSettings,
  type LlmSettingsData,
} from './types';

/**
 * Passerelle unique vers les modèles de langage (phase 13.2.1). Tout appel passe ici, jamais directement par un fournisseur.
 * Ordre des garde-fous : activation → taille → limites par membre → cache → pour chaque fournisseur de la chaîne : réglages, quotas,
 * plafonds de dépense, disjoncteur, délai → repli. Aucun appel PAYANT sans `allowPaid` ET plafond mensuel > 0 ; aucun appel du tout
 * quand l'interrupteur général est coupé. Les clés d'API ne passent jamais par ici (elles sont dans les fournisseurs).
 */
export interface GatewayRequest {
  /** Clé opaque du demandeur pour les limites (jamais envoyée au fournisseur) : « u:<id> ». */
  userKey: string;
  messages: LlmMessage[];
  maxTokens?: number;
  json?: boolean;
  /** Réponses identiques à réutiliser pour tous les membres : faux dès que la requête contient une donnée propre au membre. */
  shareable?: boolean;
}

export interface GatewayDeps {
  settings: () => Promise<LlmSettingsData> | LlmSettingsData;
  providers: ReadonlyMap<string, LlmProvider>;
  store: UsageStore;
  now?: () => Date;
  /** Retourne true si l'appel est permis (et le compte). Par défaut : fenêtre glissante en mémoire. */
  userLimiter?: (key: string, limit: number, windowMs: number) => Promise<boolean> | boolean;
  /** Interrupteur de l'environnement (LLM_ENABLED=on). Faux = aucun appel, quoi que dise la base. */
  envAllowed: boolean;
  breaker?: { failures: number; openMs: number };
}

export interface ProviderStatus {
  id: string;
  circuitOpenUntil: number | null;
  consecutiveFailures: number;
}

const microsOf = (tokensIn: number, tokensOut: number, s: LlmProviderSettings): number =>
  Math.ceil(tokensIn * s.priceInPerM + tokensOut * s.priceOutPerM);

export function createMemoryLimiter(now: () => Date = () => new Date()) {
  const hits = new Map<string, number[]>();
  return (key: string, limit: number, windowMs: number): boolean => {
    const t = now().getTime();
    const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(t);
    hits.set(key, recent);
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.every((x) => t - x >= windowMs)) hits.delete(k);
    return true;
  };
}

export function createLlmGateway(deps: GatewayDeps) {
  const now = deps.now ?? (() => new Date());
  const limiter = deps.userLimiter ?? createMemoryLimiter(now);
  const br = deps.breaker ?? { failures: 3, openMs: 5 * 60_000 };
  const state = new Map<string, { failures: number; openUntil: number }>();
  const cache = new Map<string, { at: number; text: string; providerId: string; model: string }>();

  const st = (id: string) => {
    let s = state.get(id);
    if (!s) {
      s = { failures: 0, openUntil: 0 };
      state.set(id, s);
    }
    return s;
  };

  async function complete(req: GatewayRequest): Promise<LlmOutcome> {
    const cfg = await deps.settings();
    if (!deps.envAllowed || !cfg.enabled) return { ok: false, reason: 'disabled' };

    // 1. Taille puis masquage (le masquage se fait AVANT toute clé de cache et tout envoi).
    const total = req.messages.reduce((a, m) => a + m.content.length, 0);
    if (total > cfg.maxInputChars || req.messages.length === 0 || req.messages.length > 30) return { ok: false, reason: 'too_long' };
    const messages = req.messages.map((m) => (m.role === 'system' ? m : { ...m, content: redact(m.content).text }));
    const maxTokens = Math.min(req.maxTokens ?? cfg.maxOutputTokens, cfg.maxOutputTokens);

    const t = now();
    const nowMs = t.getTime();
    const today = dayKey(t);
    const monthFrom = monthStartKey(t);

    // 2. Cache (consultation avant la limite par membre : une réponse déjà connue ne coûte rien).
    const cacheable = req.shareable === true && cfg.cacheSize > 0 && cfg.cacheTtlSeconds > 0;
    const key = createHash('sha256')
      .update(JSON.stringify([messages, maxTokens, req.json ?? false]))
      .digest('hex');
    if (cacheable) {
      const hit = cache.get(key);
      if (hit && nowMs - hit.at < cfg.cacheTtlSeconds * 1000) {
        await deps.store.add(today, hit.providerId, hit.model, { cacheHits: 1 });
        const sim = deps.providers.get(hit.providerId)?.simulated ?? false;
        return {
          ok: true,
          text: hit.text,
          providerId: hit.providerId,
          model: hit.model,
          simulated: sim,
          cached: true,
          tokensIn: 0,
          tokensOut: 0,
          costMicros: 0,
          fellBackFrom: [],
        };
      }
    }

    // 3. Limites par membre.
    if (!(await limiter(`llm:min:${req.userKey}`, cfg.perUserPerMinute, 60_000))) return { ok: false, reason: 'user_limit' };
    if (!(await limiter(`llm:day:${req.userKey}`, cfg.perUserPerDay, 86_400_000))) return { ok: false, reason: 'user_limit' };

    // 4. Chaîne de fournisseurs.
    const estIn = Math.ceil(messages.reduce((a, m) => a + m.content.length, 0) / 4);
    const global = await deps.store.totals(null, monthFrom, today);
    let lastRefusal: 'no_provider' | 'quota' | 'budget' | 'circuit' | 'timeout' | 'error' = 'no_provider';
    const tried: string[] = [];

    for (const id of cfg.order) {
      const p = deps.providers.get(id);
      const s = cfg.providers[id];
      if (!p || !s?.enabled || s.model === '') continue;
      // Un fournisseur payant n'est jamais appelé sans autorisation explicite ET plafond.
      if (p.paid && (!s.allowPaid || s.monthlyBudgetMicros <= 0)) continue;
      const c = st(id);
      if (c.openUntil > nowMs) {
        lastRefusal = 'circuit';
        continue;
      }
      const [day, month] = await Promise.all([deps.store.totals(id, today, today), deps.store.totals(id, monthFrom, today)]);
      if (
        s.dailyRequests <= 0 ||
        s.monthlyRequests <= 0 ||
        day.requests >= s.dailyRequests ||
        month.requests >= s.monthlyRequests ||
        (s.dailyTokens > 0 && day.tokensIn + day.tokensOut + estIn + maxTokens > s.dailyTokens) ||
        (s.monthlyTokens > 0 && month.tokensIn + month.tokensOut + estIn + maxTokens > s.monthlyTokens)
      ) {
        lastRefusal = 'quota';
        continue;
      }
      const worst = microsOf(estIn, maxTokens, s);
      if (p.paid) {
        if (month.costMicros + worst > s.monthlyBudgetMicros || global.costMicros + worst > cfg.globalMonthlyBudgetMicros) {
          lastRefusal = 'budget';
          continue;
        }
      }

      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), s.timeoutMs);
      try {
        const r = await p.complete(s.model, { messages, maxTokens, json: req.json, signal: ctl.signal });
        c.failures = 0;
        const cost = p.paid ? microsOf(r.tokensIn, r.tokensOut, s) : 0;
        await deps.store.add(today, id, s.model, { requests: 1, tokensIn: r.tokensIn, tokensOut: r.tokensOut, costMicros: cost });
        if (cacheable) {
          cache.set(key, { at: nowMs, text: r.text, providerId: id, model: s.model });
          while (cache.size > cfg.cacheSize) cache.delete(cache.keys().next().value!);
        }
        return {
          ok: true,
          text: r.text,
          providerId: id,
          model: s.model,
          simulated: p.simulated,
          cached: false,
          tokensIn: r.tokensIn,
          tokensOut: r.tokensOut,
          costMicros: cost,
          fellBackFrom: tried,
        };
      } catch (e) {
        const kind = e instanceof LlmProviderError ? e.kind : ctl.signal.aborted ? 'timeout' : 'network';
        await deps.store.add(today, id, s.model, { requests: 1, failures: 1 });
        c.failures += 1;
        if (kind === 'auth') c.openUntil = nowMs + 10 * 60_000;
        else if (kind === 'rate_limited') c.openUntil = nowMs + 60_000;
        else if (c.failures >= br.failures) c.openUntil = nowMs + br.openMs;
        lastRefusal = kind === 'timeout' ? 'timeout' : 'error';
        tried.push(id);
      } finally {
        clearTimeout(timer);
      }
    }
    return { ok: false, reason: lastRefusal };
  }

  function status(): ProviderStatus[] {
    const t = now().getTime();
    return [...deps.providers.keys()].map((id) => {
      const s = state.get(id);
      return { id, circuitOpenUntil: s && s.openUntil > t ? s.openUntil : null, consecutiveFailures: s?.failures ?? 0 };
    });
  }
  function resetCircuit(id?: string): void {
    if (id) state.delete(id);
    else state.clear();
  }
  return { complete, status, resetCircuit, clearCache: () => cache.clear() };
}
export type LlmGateway = ReturnType<typeof createLlmGateway>;
