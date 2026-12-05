import { PERMISSION_KEYS, type PermissionKey } from './catalog';
import { computeEffectivePermissions, type RoleGrant } from './evaluate';

/**
 * Règles de hiérarchie des rôles (pures, sans accès base) — SEUL endroit où elles sont définies.
 *
 * Principe : la hiérarchie du site est celle de Discord (`position` d'un rôle : plus grand = plus élevé). Un gestionnaire
 * de permissions ne peut modifier que des rôles STRICTEMENT inférieurs à son rôle le plus élevé. L'administrateur
 * principal (configuré côté serveur, membre du serveur) est hors hiérarchie : c'est le mécanisme de récupération.
 */

/** Position du rôle le plus élevé parmi `roleIds` (−∞ si aucun n'est connu : l'acteur ne peut alors rien gérer). */
export function topRolePosition(roleIds: readonly string[], positions: ReadonlyMap<string, number>): number {
  let top = Number.NEGATIVE_INFINITY;
  for (const id of roleIds) {
    const p = positions.get(id);
    if (p !== undefined && p > top) top = p;
  }
  return top;
}

/** Un acteur peut-il modifier les permissions d'un rôle ? Strictement inférieur à son plus haut rôle, sauf administrateur principal. */
export function canManageRole(p: { actorIsOwner: boolean; actorTopPosition: number; targetPosition: number }): boolean {
  if (p.actorIsOwner) return true;
  return p.targetPosition < p.actorTopPosition;
}

export interface SelfImpactInput {
  actorRoleIds: readonly string[];
  /** Octrois AVANT la modification (tous rôles). */
  grantsBefore: readonly RoleGrant[];
  targetRoleId: string;
  /** Permissions du rôle cible APRÈS la modification. */
  targetPermissionsAfter: readonly PermissionKey[];
}

/**
 * Permissions que l'acteur perdrait lui-même à cause de la modification (par un rôle qu'il détient).
 * Liste vide = aucune incidence sur ses propres privilèges. (Un gain est impossible : on n'accorde que ce qu'on détient.)
 */
export function permissionsLostByActor(input: SelfImpactInput): PermissionKey[] {
  if (!input.actorRoleIds.includes(input.targetRoleId)) return [];
  const before = computeEffectivePermissions({ roleIds: input.actorRoleIds, grants: input.grantsBefore });
  const grantsAfter: RoleGrant[] = [
    ...input.grantsBefore.filter((g) => g.roleId !== input.targetRoleId),
    ...input.targetPermissionsAfter.map((permission) => ({ roleId: input.targetRoleId, permission })),
  ];
  const after = computeEffectivePermissions({ roleIds: input.actorRoleIds, grants: grantsAfter });
  return PERMISSION_KEYS.filter((k) => before.has(k) && !after.has(k));
}
