/**
 * Disjoncteur minimal : après `threshold` échecs consécutifs, les appels sont court-circuités pendant `openMs`.
 * Évite de marteler Discord (et d'allonger chaque requête de 8 s) pendant une panne, sans jamais accorder de droit :
 * un disjoncteur ouvert équivaut à « non vérifié ».
 */
export class CircuitBreaker {
  private failures = 0;
  private openUntil = 0;

  constructor(
    private readonly threshold = 3,
    private readonly openMs = 5_000,
  ) {}

  isOpen(now: number): boolean {
    return now < this.openUntil;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openUntil = 0;
  }

  recordFailure(now: number): void {
    this.failures += 1;
    if (this.failures >= this.threshold) this.openUntil = now + this.openMs;
  }
}
