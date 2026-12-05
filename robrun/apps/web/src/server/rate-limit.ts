import 'server-only';
import { rateLimit as sharedRateLimit, resetLocalRateLimits, type RateResult } from '@robrun/core';
import type { Deps } from './deps';

export type { RateResult };

/** Contrôle de débit partagé entre instances (voir `@robrun/core` rate-limit). */
export function rateLimit(
  deps: Pick<Deps, 'prisma' | 'now' | 'logger'>,
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateResult> {
  return sharedRateLimit(deps, key, limit, windowMs);
}

export function resetRateLimits(): void {
  resetLocalRateLimits();
}
