import { createHash } from 'node:crypto';
import { dayKey, monthStartKey, type Reservation, type UsageStore } from './usage';
import { redact } from './redact';
import { effectiveSettings } from './modes';
import { LLM_PRESETS } from './presets';
import {
  LlmProviderError,
  type LlmMessage,
  type LlmOutcome,
  type LlmProvider,
  type LlmProviderSettings,
  type LlmSettingsData,
} from './types';

/**
 * Passerelle unique vers les modèles de langage. Tout appel passe ici, jamais directement par un fournisseur.
 *
 * Sécurité financière :
 *  - RÉSERVATION ATOMIQUE avant chaque appel (quotas + plafonds vérifiés et inscrits en une seule opération, verrou en base) puis
 *    RÉGULARISATION selon la consommation réelle ; deux requêtes simultanées ne peuvent pas dépasser un plafond.
 *  - Une requête interrompue, expirée ou refusée peut être facturée par un fournisseur payant : elle garde sa réservation
 *    (pire cas pour un délai/une coupure, coût d'entrée pour un refus) au lieu d'être remboursée.
 *  - Un fournisseur n'est jamais appelé s'il est payant sans `allowPaid` ET plafond > 0 ; la panne d'un fournisseur gratuit ne mène
 *    donc JAMAIS à un fournisseur payant non autorisé.
 *  - Arrêt général immédiat : `stopAll()` (processus) ou `enabled=false` / `mode=sans_ia` (base, relu à chaque appel).
 * Confidentialité : le cache n'existe que pour les requêtes `sensitivity: 'public'` (aucune donnée de membre, indépendantes des droits).
 */
export interface GatewayRequest {
  /** Clé opaque du demandeur pour les limites (jamais envoyée au fournisseur) : « u:<id> ». */
  userKey: string;
  messages: LlmMessage[];
  maxTokens?: number;
  json?: boolean;
  /**
   * `public` : question et contexte impersonnels, indépendants des permissions (cache partagé permis).
   * `personal` : contient ou dépend de données du membre (jamais mis en cache, jamais réutilisé).
   */
  sensitivity: 'public' | 'personal';
}

export interface GatewayDeps {
  settings: () => Promise<LlmSettingsData> | LlmSettingsData;
  providers: ReadonlyMap<string, LlmProvider>;
  store: UsageStore;
  now?: () => Date;
  userLimiter?: (key: string, limit: number, windowMs: number) => Promise<boolean> | boolean;
  /** Interrupteur de l'environnement (LLM_ENABLED=on et LLM_KILL absent). Faux = aucun appel. */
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
  const inflight = new Set<AbortController>();
  let stoppedFlag = false;
  const isStopped = (): boolean => stoppedFlag;

  const st = (id: string) => {
    let s = state.get(id);
    if (!s) {
      s = { failures: 0, openUntil: 0 };
      state.set(id, s);
    }
    return s;
  };

  async function complete(req: GatewayRequest): Promise<LlmOutcome> {
    if (isStopped()) return { ok: false, reason: 'stopped' };
    const cfg = effectiveSettings(await deps.settings());
    if (!deps.envAllowed || !cfg.enabled) return { ok: false, reason: 'disabled' };

    const total = req.messages.reduce((a, m) => a + m.content.length, 0);
    if (total > cfg.maxInputChars || req.messages.length === 0 || req.messages.length > 30) return { ok: false, reason: 'too_long' };
    const messages = req.messages.map((m) => (m.role === 'system' ? m : { ...m, content: redact(m.content).text }));
    const maxTokens = Math.min(req.maxTokens ?? cfg.maxOutputTokens, cfg.maxOutputTokens);

    const t = now();
    const nowMs = t.getTime();
    const today = dayKey(t);
    const monthFrom = monthStartKey(t);

    // Cache : réponses PUBLIQUES seulement ; la clé ne contient jamais l'identité du demandeur.
    const cacheable = req.sensitivity === 'public' && cfg.cacheSize > 0 && cfg.cacheTtlSeconds > 0;
    const key = createHash('sha256')
      .update(JSON.stringify([messages, maxTokens, req.json ?? false]))
      .digest('hex');
    if (cacheable) {
      const hit = cache.get(key);
      if (hit && nowMs - hit.at < cfg.cacheTtlSeconds * 1000) {
        await deps.store.add(today, hit.providerId, hit.model, { cacheHits: 1 });
        return {
          ok: true,
          text: hit.text,
          providerId: hit.providerId,
          model: hit.model,
          simulated: deps.providers.get(hit.providerId)?.simulated ?? false,
          cached: true,
          tokensIn: 0,
          tokensOut: 0,
          costMicros: 0,
          fellBackFrom: [],
        };
      }
    }

    if (!(await limiter(`llm:min:${req.userKey}`, cfg.perUserPerMinute, 60_000))) return { ok: false, reason: 'user_limit' };
    if (!(await limiter(`llm:day:${req.userKey}`, cfg.perUserPerDay, 86_400_000))) return { ok: false, reason: 'user_limit' };

    const estIn = Math.ceil(messages.reduce((a, m) => a + m.content.length, 0) / 4);
    let lastRefusal: 'no_provider' | 'quota' | 'budget' | 'circuit' | 'timeout' | 'error' = 'no_provider';
    const tried: string[] = [];

    for (const id of cfg.order) {
      if (isStopped()) return { ok: false, reason: 'stopped' };
      const p = deps.providers.get(id);
      const s = cfg.providers[id];
      if (!p || !s?.enabled || s.model === '') continue;
      // Jamais de repli vers un fournisseur payant non autorisé : il est simplement ignoré.
      if (p.paid && (!s.allowPaid || s.monthlyBudgetMicros <= 0)) continue;
      // Un prix déclaré à 0 rendrait le plafond de budget inopérant : fournisseur payant sans tarif complet = ignoré.
      if (p.paid && (s.priceInPerM <= 0 || s.priceOutPerM <= 0)) continue;
      const c = st(id);
      if (c.openUntil > nowMs) {
        lastRefusal = 'circuit';
        continue;
      }
      // Un fournisseur « gratuit » ne dépasse jamais son palier gratuit documenté : au-delà, le tarif n'est pas gratuit (ni connu).
      const freeCap = p.paid ? 0 : (LLM_PRESETS[id]?.freeDailyRequests ?? 0);
      const worst = p.paid ? microsOf(estIn, maxTokens, s) : 0;
      const reserved = await deps.store.reserve({
        day: today,
        monthFrom,
        providerId: id,
        model: s.model,
        tokensIn: estIn,
        tokensOut: maxTokens,
        costMicros: worst,
        limits: {
          dailyRequests: freeCap ? Math.min(s.dailyRequests, freeCap) : s.dailyRequests,
          monthlyRequests: freeCap ? Math.min(s.monthlyRequests, freeCap * 31) : s.monthlyRequests,
          dailyTokens: s.dailyTokens,
          monthlyTokens: s.monthlyTokens,
          providerMonthlyMicros: p.paid ? s.monthlyBudgetMicros : null,
          globalMonthlyMicros: cfg.globalMonthlyBudgetMicros,
        },
      });
      if (!reserved.ok) {
        lastRefusal = reserved.reason;
        continue;
      }
      const res: Reservation = reserved.reservation;

      const ctl = new AbortController();
      inflight.add(ctl);
      const timer = setTimeout(() => ctl.abort(), s.timeoutMs);
      try {
        const r = await p.complete(s.model, { messages, maxTokens, json: req.json, signal: ctl.signal });
        c.failures = 0;
        const cost = p.paid ? microsOf(r.tokensIn, r.tokensOut, s) : 0;
        // Une panne de base au règlement ne doit jamais ressembler à un échec du fournisseur (pas de second appel) :
        // la réservation (pire cas) reste comptée.
        await deps.store
          .settle(res, { tokensIn: r.tokensIn, tokensOut: r.tokensOut, costMicros: cost, failed: false })
          .catch(() => undefined);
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
        // Coupure/délai : le fournisseur a pu produire (et facturer) toute la sortie → on garde le pire cas.
        // Refus (429, 401, 400, 5xx) : au moins l'entrée a pu être facturée.
        const unknownOutcome = kind === 'timeout' || kind === 'network';
        await deps.store.settle(res, {
          tokensIn: res.tokensIn,
          tokensOut: unknownOutcome ? res.tokensOut : 0,
          costMicros: p.paid ? (unknownOutcome ? res.costMicros : microsOf(res.tokensIn, 0, s)) : 0,
          failed: true,
        });
        c.failures += 1;
        if (kind === 'auth') c.openUntil = nowMs + 10 * 60_000;
        else if (kind === 'rate_limited') c.openUntil = nowMs + 60_000;
        else if (c.failures >= br.failures) c.openUntil = nowMs + br.openMs;
        lastRefusal = kind === 'timeout' ? 'timeout' : 'error';
        tried.push(id);
      } finally {
        clearTimeout(timer);
        inflight.delete(ctl);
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
  return {
    complete,
    status,
    /** ARRÊT GÉNÉRAL : plus aucun appel, appels en cours interrompus. */
    stopAll(): void {
      stoppedFlag = true;
      for (const c of inflight) c.abort();
    },
    resume(): void {
      stoppedFlag = false;
    },
    isStopped,
    resetCircuit(id?: string): void {
      if (id) state.delete(id);
      else state.clear();
    },
    clearCache: () => cache.clear(),
  };
}
export type LlmGateway = ReturnType<typeof createLlmGateway>;
