/**
 * Horloge de test contrôlée (références visuelles reproductibles).
 *
 * Si `ROBRUN_TEST_CLOCK` contient un instant ISO valide, le SITE utilise cet instant fixe comme « maintenant » pour tout ce qui passe par
 * `deps.now()` (progression, calendrier du centre de commandement…). Elle est IGNORÉE en production : aucune donnée réelle ne peut ainsi
 * être lue ou écrite avec une date truquée. Elle ne modifie ni l'horloge de la base (`now()` SQL) ni celle du navigateur.
 */
export function testClockInstant(env: Record<string, string | undefined> = process.env): Date | null {
  if (env.NODE_ENV === 'production') return null;
  const raw = env.ROBRUN_TEST_CLOCK;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** « Maintenant » du site : l'horloge de test si elle est active (hors production), sinon l'heure réelle. */
export function siteNow(env: Record<string, string | undefined> = process.env): Date {
  return testClockInstant(env) ?? new Date();
}
