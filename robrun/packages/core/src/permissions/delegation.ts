import { isPermissionKey, type PermissionKey } from './catalog';

export interface PermissionChange {
  add: PermissionKey[];
  remove: PermissionKey[];
}

/** Différence entre l'état actuel et l'état demandé pour un rôle. */
export function diffPermissions(current: readonly string[], requested: readonly PermissionKey[]): PermissionChange {
  const cur = new Set(current.filter(isPermissionKey));
  const req = new Set(requested);
  return {
    add: [...req].filter((p) => !cur.has(p)),
    remove: [...cur].filter((p) => !req.has(p)),
  };
}

/**
 * Anti-élévation de privilèges : on ne peut accorder ou retirer que des permissions que l'on détient soi-même.
 * Ainsi, un gestionnaire de permissions ne peut ni s'octroyer (ni octroyer à un tiers) un droit qu'il n'a pas,
 * ni retirer un droit supérieur aux siens (ex. ôter `admin.access` à un administrateur).
 * Retourne les permissions interdites (liste vide = changement autorisé).
 */
export function forbiddenChanges(change: PermissionChange, actorPermissions: ReadonlySet<PermissionKey>): PermissionKey[] {
  return [...change.add, ...change.remove].filter((p) => !actorPermissions.has(p));
}
