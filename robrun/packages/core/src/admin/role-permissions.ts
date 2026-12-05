import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import type { DiscordRoleData } from '../discord/types';
import { PERMISSION_KEYS, isPermissionKey, type PermissionKey } from '../permissions/catalog';
import { computeEffectivePermissions } from '../permissions/evaluate';
import { diffPermissions, forbiddenChanges, type PermissionChange } from '../permissions/delegation';
import { canManageRole, permissionsLostByActor, topRolePosition } from '../permissions/hierarchy';
import { lockPermissionWrites } from '../permissions/lock';

export interface RoleEditActor {
  discordId: string;
  username: string;
  /** Rôles de l'acteur, issus d'une vérification Discord FRAÎCHE (jamais d'un cache ancien). */
  roleIds: readonly string[];
  /** Administrateur principal configuré côté serveur, présent sur le serveur. */
  isOwner: boolean;
}

export type SetRolePermissionsResult =
  | { ok: true; role: { id: string; name: string }; change: PermissionChange }
  | { ok: false; code: 'role_not_found' }
  | { ok: false; code: 'hierarchy'; roleName: string }
  | { ok: false; code: 'elevation'; roleName: string; permissions: PermissionKey[] }
  | { ok: false; code: 'self_impact'; roleName: string; permissions: PermissionKey[] };

/**
 * Remplace l'ensemble des permissions d'un rôle, en appliquant TOUTES les règles d'autorisation de la modification
 * dans une seule transaction verrouillée :
 *
 *  1. verrou global des modifications → la lecture de l'état, les contrôles et l'écriture forment un bloc indivisible
 *     (deux modifications simultanées s'appliquent l'une après l'autre, sans mise à jour perdue) ;
 *  2. hiérarchie : le rôle cible doit être strictement inférieur au plus haut rôle de l'acteur (hors admin principal) ;
 *  3. anti-élévation : on n'accorde / ne retire que des permissions que l'on détient ;
 *  4. auto-modification : la modification ne doit pas retirer à l'acteur ses propres privilèges (via un rôle qu'il détient) ;
 *  5. écriture + journal d'audit dans la même transaction (les refus sont aussi journalisés).
 *
 * `liveRoles` : liste des rôles lue en direct sur Discord juste avant l'appel (positions faisant foi).
 */
export async function setRolePermissions(
  prisma: PrismaClient,
  p: {
    actor: RoleEditActor;
    roleId: string;
    requested: readonly PermissionKey[];
    liveRoles: readonly DiscordRoleData[];
    ip?: string | null;
  },
): Promise<SetRolePermissionsResult> {
  return prisma.$transaction(async (tx) => {
    await lockPermissionWrites(tx);

    const live = p.liveRoles.find((r) => r.id === p.roleId);
    const role = await tx.discordRole.findFirst({ where: { id: p.roleId, deletedAt: null }, include: { permissions: true } });
    if (!role || !live) return { ok: false, code: 'role_not_found' } as const;

    // Position faisant foi : celle de Discord (le cache est resynchronisé au passage).
    if (role.position !== live.position || role.name !== live.name) {
      await tx.discordRole.update({ where: { id: role.id }, data: { position: live.position, name: live.name, color: live.color } });
    }

    const base = {
      category: 'PERMISSIONS' as const,
      actorDiscordId: p.actor.discordId,
      actorName: p.actor.username,
      targetType: 'role',
      targetId: role.id,
      ip: p.ip ?? null,
    };
    const blocked = async (action: string, permissions: PermissionKey[] | null, extra: Record<string, string | number | null> = {}) => {
      await writeAudit(tx, { ...base, action, details: { roleName: live.name, ...(permissions ? { permissions } : {}), ...extra } });
    };

    // 2. Hiérarchie.
    const positions = new Map(p.liveRoles.map((r) => [r.id, r.position]));
    const actorTop = topRolePosition(p.actor.roleIds, positions);
    if (!canManageRole({ actorIsOwner: p.actor.isOwner, actorTopPosition: actorTop, targetPosition: live.position })) {
      await blocked('permission.hierarchy_blocked', null, {
        rolePosition: live.position,
        actorTopPosition: Number.isFinite(actorTop) ? actorTop : null,
      });
      return { ok: false, code: 'hierarchy', roleName: live.name } as const;
    }

    // Permissions de l'acteur recalculées SOUS verrou, depuis les octrois à jour.
    const grants = await tx.rolePermission.findMany({
      where: { roleId: { in: [...p.actor.roleIds] }, role: { deletedAt: null } },
      select: { roleId: true, permission: true },
    });
    const actorPerms = computeEffectivePermissions({ roleIds: p.actor.roleIds, grants, isOwner: p.actor.isOwner });

    const change = diffPermissions(
      role.permissions.map((g) => g.permission),
      p.requested,
    );

    // 3. Anti-élévation.
    const forbidden = forbiddenChanges(change, actorPerms);
    if (forbidden.length > 0) {
      await blocked('permission.escalation_blocked', forbidden);
      return { ok: false, code: 'elevation', roleName: live.name, permissions: forbidden } as const;
    }

    // 4. Auto-modification (inutile pour l'admin principal, qui détient tout le catalogue par configuration).
    if (!p.actor.isOwner) {
      const afterPerms = [
        ...new Set(
          role.permissions
            .map((g) => g.permission)
            .filter(isPermissionKey)
            .filter((k) => !change.remove.includes(k))
            .concat(change.add),
        ),
      ];
      const lost = permissionsLostByActor({
        actorRoleIds: p.actor.roleIds,
        grantsBefore: grants,
        targetRoleId: role.id,
        targetPermissionsAfter: afterPerms,
      });
      if (lost.length > 0) {
        await blocked('permission.self_modification_blocked', lost);
        return { ok: false, code: 'self_impact', roleName: live.name, permissions: lost } as const;
      }
    }

    // 5. Écriture + audit.
    if (change.remove.length) await tx.rolePermission.deleteMany({ where: { roleId: role.id, permission: { in: change.remove } } });
    if (change.add.length) {
      await tx.rolePermission.createMany({
        data: change.add.map((permission) => ({ roleId: role.id, permission, grantedById: p.actor.discordId })),
        skipDuplicates: true,
      });
    }
    for (const permission of change.add)
      await writeAudit(tx, { ...base, action: 'permission.granted', details: { permission, roleName: live.name } });
    for (const permission of change.remove)
      await writeAudit(tx, { ...base, action: 'permission.revoked', details: { permission, roleName: live.name } });
    return { ok: true, role: { id: role.id, name: live.name }, change } as const;
  });
}

/** Tous les octrois en vigueur (utile aux tests et au diagnostic) : permissions détenues par un ensemble de rôles. */
export async function effectivePermissionsForRoles(
  prisma: PrismaClient,
  roleIds: readonly string[],
  isOwner = false,
): Promise<Set<PermissionKey>> {
  if (isOwner) return new Set(PERMISSION_KEYS);
  const grants = roleIds.length
    ? await prisma.rolePermission.findMany({
        where: { roleId: { in: [...roleIds] }, role: { deletedAt: null } },
        select: { roleId: true, permission: true },
      })
    : [];
  return computeEffectivePermissions({ roleIds, grants });
}
