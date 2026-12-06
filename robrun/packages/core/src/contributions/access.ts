import { topRolePosition } from '../permissions/hierarchy';

/**
 * Hiérarchie des contributions (pure). Réutilise la règle de la phase 1.1 (position des rôles Discord, strictement inférieur)
 * appliquée au MEMBRE concerné :
 *  - on n'enregistre ni ne corrige une contribution d'un membre de rang ÉGAL ou SUPÉRIEUR au plus haut rôle de l'acteur
 *    (donc ni capitaine pour capitaine, ni capitaine pour fondateur) ;
 *  - on ne touche jamais à ses propres contributions ;
 *  - l'administrateur principal (configuration serveur) est hors hiérarchie, comme pour les permissions de rôles ; ses actions
 *    sur lui-même restent journalisées.
 */
export type ContributionActorDecision = { allowed: true } | { allowed: false; reason: 'self' | 'hierarchy' };

export function evaluateContributionActor(p: {
  actorIsOwner: boolean;
  actorDiscordId: string;
  targetDiscordId: string;
  actorRoleIds: readonly string[];
  targetRoleIds: readonly string[];
  /** Positions Discord des rôles (lues en direct). Un rôle inconnu n'a aucune position. */
  positions: ReadonlyMap<string, number>;
}): ContributionActorDecision {
  if (p.actorIsOwner) return { allowed: true };
  if (p.actorDiscordId === p.targetDiscordId) return { allowed: false, reason: 'self' };
  const actorTop = topRolePosition(p.actorRoleIds, p.positions);
  // Un membre sans rôle connu est au plus bas (−∞) : tout acteur qui a un rôle connu lui est supérieur.
  const targetTop = topRolePosition(p.targetRoleIds, p.positions);
  if (Number.isFinite(actorTop) && targetTop < actorTop) return { allowed: true };
  return { allowed: false, reason: 'hierarchy' };
}
