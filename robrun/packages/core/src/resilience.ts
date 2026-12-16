/**
 * Résilience des boucles du bot (phase 13.1) : quand un cycle échoue (base ou Discord indisponible), le délai avant le suivant
 * double (plafonné) au lieu de marteler le service en panne et de remplir les journaux ; il revient à la normale au premier
 * succès. Aucune file n'est perdue : les tâches restent en base (verrous, nonces et repères évitent les doublons à la reprise).
 */
export interface Backoff {
  /** Enregistre l'issue d'un cycle. */
  record(failed: boolean): void;
  /** Délai avant le prochain cycle, en ms, à partir du délai normal. */
  delay(baseMs: number): number;
  readonly failures: number;
}

export function createBackoff(opts: { maxMs?: number; maxDoublings?: number; random?: () => number } = {}): Backoff {
  const maxMs = opts.maxMs ?? 10 * 60_000;
  const maxDoublings = opts.maxDoublings ?? 6;
  const random = opts.random ?? Math.random;
  let failures = 0;
  return {
    record(failed) {
      failures = failed ? failures + 1 : 0;
    },
    delay(baseMs) {
      if (failures === 0) return baseMs;
      const raw = Math.min(maxMs, baseMs * 2 ** Math.min(failures, maxDoublings));
      return Math.round(Math.max(baseMs, raw * (0.9 + random() * 0.2)));
    },
    get failures() {
      return failures;
    },
  };
}
