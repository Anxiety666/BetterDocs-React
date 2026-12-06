import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { setRolePermissions, type RoleEditActor } from '../admin/role-permissions';
import type { DiscordRoleData } from '../discord/types';
import { FINANCE_MANAGER_PERMISSIONS, sortPermissions } from '../permissions/templates';
import { isPermissionKey, type PermissionKey } from '../permissions/catalog';

/**
 * Rôles Discord RÉELS autorisés à gérer les finances du clan. Seuls ces deux identifiants sont reconnus (jamais un nom de rôle) ;
 * ils reçoivent EXACTEMENT les mêmes permissions financières. Ces valeurs sont des identifiants publics Discord, pas des secrets.
 */
export const FINANCE_ROLES = [
  { id: '1571924444367028272', label: 'Capitaine' },
  { id: '1571926147065847938', label: 'Officier' },
] as const;

export type FinanceRoleStatus = 'applied' | 'unchanged' | 'absent' | 'managed' | 'hierarchy' | 'elevation' | 'self_impact';

export interface FinanceRoleReport {
  id: string;
  label: string;
  /** Nom du rôle sur le serveur Discord configuré (relu en direct) ; null s'il n'y existe pas. */
  discordName: string | null;
  /** Le rôle existe-t-il sur le serveur Discord CONFIGURÉ ? Sinon rien n'est appliqué. */
  inGuild: boolean;
  /** Permissions financières encore manquantes à ce rôle. */
  missing: PermissionKey[];
}

/** Un rôle n'est valide que s'il est dans la liste des rôles du serveur configuré (lue en direct), n'est pas @everyone (id = serveur) ni géré par une intégration. */
function liveRole(liveRoles: readonly DiscordRoleData[], guildId: string, id: string): DiscordRoleData | null {
  if (id === guildId) return null;
  const r = liveRoles.find((x) => x.id === id);
  return r && !r.managed ? r : null;
}

/** État actuel (lecture seule) : pour chaque rôle financier, présence sur le serveur configuré et permissions manquantes. */
export async function inspectFinanceRoles(
  prisma: PrismaClient,
  p: { liveRoles: readonly DiscordRoleData[]; guildId: string },
): Promise<FinanceRoleReport[]> {
  const grants = await prisma.rolePermission.findMany({
    where: { roleId: { in: FINANCE_ROLES.map((r) => r.id) } },
    select: { roleId: true, permission: true },
  });
  return FINANCE_ROLES.map((r) => {
    const live = liveRole(p.liveRoles, p.guildId, r.id);
    const have = new Set(grants.filter((g) => g.roleId === r.id).map((g) => g.permission));
    return {
      id: r.id,
      label: r.label,
      discordName: live?.name ?? null,
      inGuild: live !== null,
      missing: live ? FINANCE_MANAGER_PERMISSIONS.filter((k) => !have.has(k)) : [],
    };
  });
}

export interface FinanceRoleResult {
  id: string;
  label: string;
  status: FinanceRoleStatus;
  added: PermissionKey[];
}

/**
 * Applique les permissions financières aux deux rôles réels, UNIQUEMENT s'ils existent sur le serveur configuré (vérifié en
 * direct). Mode « ajout » : rien n'est jamais retiré. Passe par `setRolePermissions` (hiérarchie, anti-élévation, auto-impact,
 * verrou, audit) : l'acteur doit détenir lui-même ces permissions et dominer ces rôles. N'accorde AUCUNE permission d'administration.
 */
export async function applyFinanceRoles(
  prisma: PrismaClient,
  p: { actor: RoleEditActor; liveRoles: readonly DiscordRoleData[]; guildId: string; ip?: string | null },
): Promise<FinanceRoleResult[]> {
  const results: FinanceRoleResult[] = [];
  for (const role of FINANCE_ROLES) {
    const live = liveRole(p.liveRoles, p.guildId, role.id);
    if (!live) {
      const raw = p.liveRoles.find((x) => x.id === role.id);
      results.push({ id: role.id, label: role.label, status: raw?.managed ? 'managed' : 'absent', added: [] });
      continue;
    }
    // Cache du rôle (la synchronisation du bot le crée normalement ; on ne fait que le rendre présent s'il manque encore).
    await prisma.discordRole.upsert({
      where: { id: role.id },
      create: { id: role.id, name: live.name, color: live.color, position: live.position },
      update: { deletedAt: null },
    });
    const current = await prisma.rolePermission.findMany({ where: { roleId: role.id }, select: { permission: true } });
    const requested = sortPermissions([...current.map((c) => c.permission).filter(isPermissionKey), ...FINANCE_MANAGER_PERMISSIONS]);
    const res = await setRolePermissions(prisma, { actor: p.actor, roleId: role.id, requested, liveRoles: p.liveRoles, ip: p.ip ?? null });
    if (!res.ok) {
      const code = res.code === 'role_not_found' ? 'absent' : res.code;
      results.push({ id: role.id, label: role.label, status: code, added: [] });
      continue;
    }
    await prisma.$transaction(async (tx) => {
      await tx.discordRole.update({ where: { id: role.id }, data: { templateKey: 'capitaine', templateAppliedAt: new Date() } });
      if (res.change.add.length === 0) return; // rien de modifié : pas de trace superflue
      await writeAudit(tx, {
        category: 'PERMISSIONS',
        action: 'finance_role.applied',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'role',
        targetId: role.id,
        details: { roleName: live.name, added: res.change.add.length },
        ip: p.ip ?? null,
      });
    });
    results.push({ id: role.id, label: role.label, status: res.change.add.length > 0 ? 'applied' : 'unchanged', added: res.change.add });
  }
  return results;
}
