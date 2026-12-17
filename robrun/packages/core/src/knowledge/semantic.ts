/**
 * Moteur sémantique géré (phase 13.2). Désactivé par défaut en PRODUCTION ; toute indisponibilité (désactivé, mémoire, file pleine, erreur,
 * délai dépassé, circuit ouvert) lève `SemanticUnavailable` : l'appelant retombe alors sur le moteur lexical, sans erreur visible.
 * Le modèle vit dans un PROCESSUS ENFANT chargé à la demande puis arrêté après inactivité : c'est le seul moyen de rendre réellement la
 * mémoire native (onnxruntime) au système (mesuré : décharger le modèle dans le même processus ne libère que ≈ 15 %).
 * Le cache garde, en mémoire seulement (jamais persisté, borné), les vecteurs indexés par le texte NORMALISÉ des questions récentes de tous les membres.
 */
import type { TextEncoder } from './embeddings';

export class SemanticUnavailable extends Error {
  constructor(public readonly reason: 'disabled' | 'memory' | 'busy' | 'timeout' | 'error' | 'circuit' | 'closed') {
    super(`semantic_${reason}`);
  }
}

export interface SemanticConfig {
  enabled: boolean;
  model: string;
  dim: number;
  idleSeconds: number;
  maxConcurrent: number;
  maxQueue: number;
  /** Mémoire totale du site (RSS, Mo) au-delà de laquelle le modèle n'est PAS chargé. */
  memoryCeilingMb: number;
  cacheSize: number;
  timeoutMs: number;
  /** Chemin du script du processus enfant (JavaScript pur). */
  workerPath: string | null;
}

export const SEMANTIC_DEFAULTS = {
  model: 'Xenova/multilingual-e5-small',
  dim: 384,
  idleSeconds: 120,
  maxConcurrent: 2,
  maxQueue: 8,
  memoryCeilingMb: 900,
  cacheSize: 300,
  timeoutMs: 8000,
} as const;

type Env = Record<string, string | undefined>;
const int = (v: string | undefined, d: number, min: number, max: number): number => {
  const n = v === undefined || v.trim() === '' ? NaN : Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : d;
};

/** Lecture de l'environnement : `ASSISTANT_SEMANTIC=on|off` (défaut : off en production, off aussi en test, on en développement). */
function validModel(v: string | null): string {
  return v !== null && /^[\w.-]+\/[\w.-]+$/.test(v) ? v : SEMANTIC_DEFAULTS.model;
}

function nonEmpty(v: string | undefined): string | null {
  const t = v?.trim();
  return t === undefined || t === '' ? null : t;
}

export function semanticConfigFromEnv(env: Env): SemanticConfig {
  const mode = env.ASSISTANT_SEMANTIC?.trim().toLowerCase();
  const production = env.NODE_ENV === 'production';
  const enabled = mode === 'on' ? true : mode === 'off' ? false : !production && env.NODE_ENV !== 'test';
  return {
    enabled,
    model: validModel(nonEmpty(env.ASSISTANT_SEMANTIC_MODEL)),
    dim: int(env.ASSISTANT_SEMANTIC_DIM, SEMANTIC_DEFAULTS.dim, 8, 4096),
    idleSeconds: int(env.ASSISTANT_SEMANTIC_IDLE_SECONDS, SEMANTIC_DEFAULTS.idleSeconds, 5, 86_400),
    maxConcurrent: int(env.ASSISTANT_SEMANTIC_MAX_CONCURRENT, SEMANTIC_DEFAULTS.maxConcurrent, 1, 8),
    maxQueue: int(env.ASSISTANT_SEMANTIC_MAX_QUEUE, SEMANTIC_DEFAULTS.maxQueue, 0, 100),
    memoryCeilingMb: int(env.ASSISTANT_SEMANTIC_MEMORY_CEILING_MB, SEMANTIC_DEFAULTS.memoryCeilingMb, 200, 16_000),
    cacheSize: int(env.ASSISTANT_SEMANTIC_CACHE, SEMANTIC_DEFAULTS.cacheSize, 0, 5000),
    timeoutMs: int(env.ASSISTANT_SEMANTIC_TIMEOUT_MS, SEMANTIC_DEFAULTS.timeoutMs, 500, 60_000),
    workerPath: nonEmpty(env.ASSISTANT_SEMANTIC_WORKER),
  };
}

/** Un « moteur brut » : charge le modèle, encode, puis se ferme (libère la mémoire). */
export interface RawEncoder {
  encode(texts: readonly string[], kind: 'query' | 'passage'): Promise<number[][]>;
  close(): Promise<void>;
}
export type RawLoader = () => Promise<RawEncoder>;

export interface SemanticStats {
  enabled: boolean;
  model: string;
  state: 'disabled' | 'unloaded' | 'loading' | 'loaded' | 'circuit_open';
  loads: number;
  unloads: number;
  requests: number;
  cacheHits: number;
  rejectedBusy: number;
  rejectedMemory: number;
  failures: number;
  inFlight: number;
  queued: number;
  lastError: string | null;
  lastLoadMs: number | null;
  cacheEntries: number;
}

export interface ManagedEncoder extends TextEncoder {
  stats(): SemanticStats;
  /** Arrête le modèle tout de suite (tests, arrêt propre). */
  shutdown(): Promise<void>;
}

export interface ManagedDeps {
  loader: RawLoader;
  /** RSS courant en Mo (injectable pour les tests). */
  rssMb?: () => number;
  now?: () => number;
}

const normalizeQuery = (q: string): string => q.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 500);

export function createManagedEncoder(cfg: SemanticConfig, deps: ManagedDeps): ManagedEncoder {
  const rssMb = deps.rssMb ?? (() => Math.round(process.memoryUsage().rss / 1e6));
  const now = deps.now ?? (() => Date.now());
  const st = {
    loads: 0,
    unloads: 0,
    requests: 0,
    cacheHits: 0,
    rejectedBusy: 0,
    rejectedMemory: 0,
    failures: 0,
    lastError: null as string | null,
    lastLoadMs: null as number | null,
  };
  let raw: RawEncoder | null = null;
  let loading: Promise<RawEncoder> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = 0;
  const waiters: (() => void)[] = [];
  let consecutiveFailures = 0;
  let circuitUntil = 0;
  const cache = new Map<string, number[]>();

  const stopIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
  };
  const unload = async () => {
    stopIdle();
    const r = raw;
    raw = null;
    if (!r) return;
    st.unloads++;
    await r.close().catch(() => undefined);
  };
  const armIdle = () => {
    stopIdle();
    idleTimer = setTimeout(() => {
      if (inFlight === 0 && waiters.length === 0) void unload();
      else armIdle();
    }, cfg.idleSeconds * 1000);
    idleTimer.unref();
  };
  const fail = (e: unknown) => {
    st.failures++;
    // Code de raison seulement : le message brut de l'enfant peut contenir un chemin local ou une URL.
    st.lastError = e instanceof SemanticUnavailable ? e.reason : 'error';
    if (++consecutiveFailures >= 3) circuitUntil = now() + 5 * 60_000;
  };
  const acquire = async (): Promise<void> => {
    if (inFlight < cfg.maxConcurrent) {
      inFlight++;
      return;
    }
    if (waiters.length >= cfg.maxQueue) {
      st.rejectedBusy++;
      throw new SemanticUnavailable('busy');
    }
    await new Promise<void>((resolve) => waiters.push(resolve));
    inFlight++;
  };
  const release = () => {
    inFlight--;
    waiters.shift()?.();
  };
  const ensureLoaded = async (): Promise<RawEncoder> => {
    if (raw) return raw;
    if (rssMb() > cfg.memoryCeilingMb) {
      st.rejectedMemory++;
      throw new SemanticUnavailable('memory');
    }
    loading ??= (async () => {
      const t = now();
      try {
        const r = await deps.loader();
        raw = r;
        st.loads++;
        st.lastLoadMs = now() - t;
        return r;
      } finally {
        loading = null;
      }
    })();
    return loading;
  };
  const withTimeout = <T>(p: Promise<T>, ms = cfg.timeoutMs): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => reject(new SemanticUnavailable('timeout')), ms);
      t.unref();
      p.then(
        (v) => {
          clearTimeout(t);
          resolve(v);
        },
        (e: unknown) => {
          clearTimeout(t);
          reject(e instanceof Error ? e : new Error('erreur'));
        },
      );
    });

  const encoder: ManagedEncoder = {
    model: cfg.model,
    dim: cfg.dim,
    async encode(texts, kind) {
      if (!cfg.enabled) throw new SemanticUnavailable('disabled');
      if (now() < circuitUntil) throw new SemanticUnavailable('circuit');
      st.requests++;
      const cacheable = kind === 'query' && texts.length === 1 && cfg.cacheSize > 0;
      const key = cacheable ? normalizeQuery(texts[0] ?? '') : '';
      if (cacheable) {
        const hit = cache.get(key);
        if (hit) {
          cache.delete(key);
          cache.set(key, hit);
          st.cacheHits++;
          return [hit];
        }
      }
      await acquire();
      try {
        stopIdle();
        const r = await withTimeout(ensureLoaded(), Math.max(cfg.timeoutMs, 60_000));
        const out = await withTimeout(r.encode(texts, kind));
        consecutiveFailures = 0;
        if (cacheable && out[0]) {
          cache.set(key, out[0]);
          if (cache.size > cfg.cacheSize) cache.delete(cache.keys().next().value!);
        }
        return out;
      } catch (e) {
        if (!(e instanceof SemanticUnavailable && (e.reason === 'memory' || e.reason === 'busy'))) fail(e);
        // Un chargement ou un calcul bloqué : on arrête le processus, il sera relancé à la demande.
        if (e instanceof SemanticUnavailable && e.reason === 'timeout') void unload();
        throw e instanceof SemanticUnavailable ? e : new SemanticUnavailable('error');
      } finally {
        release();
        if (raw) armIdle();
      }
    },
    stats() {
      return {
        enabled: cfg.enabled,
        model: cfg.model,
        state: !cfg.enabled ? 'disabled' : now() < circuitUntil ? 'circuit_open' : loading ? 'loading' : raw ? 'loaded' : 'unloaded',
        ...st,
        inFlight,
        queued: waiters.length,
        cacheEntries: cache.size,
      };
    },
    async shutdown() {
      await unload();
    },
  };
  return encoder;
}
