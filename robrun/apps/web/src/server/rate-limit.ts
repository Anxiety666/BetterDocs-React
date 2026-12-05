import 'server-only';

/**
 * Limiteur à fenêtre glissante, en mémoire du processus. Suffisant pour une instance unique ;
 * pour plusieurs instances, remplacer par un magasin partagé (Redis) en conservant cette interface.
 */
const g = globalThis as unknown as { __robrunHits?: Map<string, number[]> };
const hits = (g.__robrunHits ??= new Map<string, number[]>());
const MAX_KEYS = 20_000;

export interface RateResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateResult {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - recent[0]!)) / 1000)) };
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > MAX_KEYS) {
    for (const [k, v] of hits) {
      if (v.every((t) => now - t >= windowMs)) hits.delete(k);
      if (hits.size <= MAX_KEYS * 0.8) break;
    }
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimits(): void {
  hits.clear();
}
