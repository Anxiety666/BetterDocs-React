import { PERMISSION_KEYS, isPermissionKey, type PermissionKey } from './catalog';

export interface RoleGrant {
  roleId: string;
  permission: string;
}

export interface EffectivePermissionsInput {
  /** Rôles Discord actuellement détenus par le membre (IDs, jamais des noms). */
  roleIds: readonly string[];
  /** Octrois connus (rôle -> permission). */
  grants: readonly RoleGrant[];
  /** Administrateur principal configuré côté serveur : détient toutes les permissions du catalogue. */
  isOwner?: boolean;
}

/**
 * Calcule les permissions effectives : union des permissions de tous les rôles détenus.
 * Refus par défaut : seule une permission explicitement octroyée ET présente au catalogue est retenue.
 */
export function computeEffectivePermissions(input: EffectivePermissionsInput): Set<PermissionKey> {
  if (input.isOwner) return new Set(PERMISSION_KEYS);
  const held = new Set(input.roleIds);
  const result = new Set<PermissionKey>();
  for (const grant of input.grants) {
    if (held.has(grant.roleId) && isPermissionKey(grant.permission)) result.add(grant.permission);
  }
  return result;
}

export function hasPermission(perms: ReadonlySet<PermissionKey>, key: PermissionKey): boolean {
  return perms.has(key);
}

/** Vrai si TOUTES les permissions demandées sont détenues (liste vide = aucune exigence de permission). */
export function hasAllPermissions(perms: ReadonlySet<PermissionKey>, required: readonly PermissionKey[]): boolean {
  return required.every((p) => perms.has(p));
}

/** Pour chaque permission effective, la liste des rôles qui l'accordent (affichage administrateur). */
export function explainPermissions(input: EffectivePermissionsInput): Map<PermissionKey, { roleIds: string[]; viaOwner: boolean }> {
  const out = new Map<PermissionKey, { roleIds: string[]; viaOwner: boolean }>();
  if (input.isOwner) {
    for (const key of PERMISSION_KEYS) out.set(key, { roleIds: [], viaOwner: true });
  }
  const held = new Set(input.roleIds);
  for (const grant of input.grants) {
    if (!held.has(grant.roleId) || !isPermissionKey(grant.permission)) continue;
    const entry = out.get(grant.permission) ?? { roleIds: [], viaOwner: false };
    if (!entry.roleIds.includes(grant.roleId)) entry.roleIds.push(grant.roleId);
    out.set(grant.permission, entry);
  }
  return out;
}
