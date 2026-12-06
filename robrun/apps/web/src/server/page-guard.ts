import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { PermissionKey } from '@robrun/core';
import { routeAnyOf, routeRequirements, type RoutePath } from '@/lib/routes';
import { authenticate, type AuthContext } from './guard';
import { getDeps } from './deps';

/**
 * Garde des pages (composants serveur). À appeler dans CHAQUE page privée : les layouts Next.js ne sont pas
 * ré-exécutés à chaque navigation, ils ne constituent donc pas un point de contrôle suffisant.
 */
export async function requirePage(required: readonly PermissionKey[], anyOf?: readonly PermissionKey[]): Promise<AuthContext> {
  const deps = getDeps();
  const outcome = await authenticate(deps, (await headers()).get('cookie'), required, { anyOf });
  switch (outcome.status) {
    case 'ok':
      return outcome.ctx;
    case 'unauthenticated':
      redirect(outcome.hadCookie ? '/connexion?erreur=session-expiree' : '/connexion');
    // eslint-disable-next-line no-fallthrough
    case 'unavailable':
      redirect('/acces-refuse?raison=verification-impossible');
    // eslint-disable-next-line no-fallthrough
    case 'forbidden':
      redirect(`/acces-refuse?raison=${outcome.reason}`);
  }
}

/** Raccourci : exige les permissions déclarées pour la route dans la table centrale. */
export function requireRoute(path: RoutePath): Promise<AuthContext> {
  return requirePage(routeRequirements(path), routeAnyOf(path));
}

/** Contexte facultatif (pages publiques qui s'adaptent à une session existante). */
export async function optionalContext(): Promise<AuthContext | null> {
  const outcome = await authenticate(getDeps(), (await headers()).get('cookie'), []);
  return outcome.status === 'ok' ? outcome.ctx : outcome.status === 'forbidden' ? (outcome.ctx ?? null) : null;
}
