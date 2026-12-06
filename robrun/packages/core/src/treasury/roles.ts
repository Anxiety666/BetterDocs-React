import type { PrismaClient } from '@robrun/db';
import { setRolePermissions, type RoleEditActor } from '../admin/role-permissions';
import { writeAudit } from '../audit';
import type { DiscordRoleData } from '../discord/types';
import { FINANCE_ROLES, RECRUIT_ROLE, liveRole, type FinanceRoleStatus } from '../finance-roles';
import { isPermissionKey, type PermissionKey } from '../permissions/catalog';
import { effectiveTemplatePermissions, sortPermissions } from '../permissions/templates';
import { updateTemplate } from '../templates/service';
import { TREASURY_FOUNDER_PERMISSIONS, TREASURY_MANAGER_PERMISSIONS, TREASURY_PERMISSIONS } from './constants';

/**
 * Attribution EXPLICITE des droits de trésorerie (jamais automatique) :
 *  - rôles Capitaine et Officier (identifiants réels) : consulter, historique, enregistrer, corriger — PAS le rapprochement ;
 *  - modèle « Fondateur » : les cinq droits (il les contient par défaut ; si l'administrateur l'a personnalisé avant la phase 5, il est complété) ;
 *  - rôle Recrue : JAMAIS élargi. Il garde sa lecture seule des finances ; le panneau signale tout droit de trésorerie qu'il porterait déjà.
 * Tout passe par `setRolePermissions` / `updateTemplate` (hiérarchie, anti-élévation, verrou, audit).
 */

export interface TreasuryRoleReport {
  id: string;
  label: string;
  discordName: string | null;
  inGuild: boolean;
  missing: PermissionKey[];
}

export interface TreasuryRolesState {
  roles: TreasuryRoleReport[];
  founderTemplate: { missing: PermissionKey[]; version: number };
  /** Droits de trésorerie portés par le rôle Recrue (anormal : à retirer depuis le panneau de la Recrue). */
  recruitHolds: PermissionKey[];
}

const heldBy = async (prisma: PrismaClient, roleId: string): Promise<PermissionKey[]> =>
  (await prisma.rolePermission.findMany({ where: { roleId }, select: { permission: true } }))
    .map((r) => r.permission)
    .filter(isPermissionKey);

export async function inspectTreasuryRoles(
  prisma: PrismaClient,
  p: { liveRoles: readonly DiscordRoleData[]; guildId: string },
): Promise<TreasuryRolesState> {
  const roles: TreasuryRoleReport[] = [];
  for (const r of FINANCE_ROLES) {
    const live = liveRole(p.liveRoles, p.guildId, r.id);
    const have = new Set(await heldBy(prisma, r.id));
    roles.push({
      id: r.id,
      label: r.label,
      discordName: live?.name ?? null,
      inGuild: live !== null,
      missing: live ? TREASURY_MANAGER_PERMISSIONS.filter((k) => !have.has(k)) : [],
    });
  }
  const tpl = await prisma.permissionTemplate.findUnique({ where: { key: 'fondateur' } });
  const effective = new Set(effectiveTemplatePermissions('fondateur', tpl?.permissions));
  const recruit = new Set(await heldBy(prisma, RECRUIT_ROLE.id));
  return {
    roles,
    founderTemplate: { missing: TREASURY_FOUNDER_PERMISSIONS.filter((k) => !effective.has(k)), version: tpl?.version ?? 0 },
    recruitHolds: TREASURY_PERMISSIONS.filter((k) => recruit.has(k)),
  };
}

export interface TreasuryRoleResult {
  id: string;
  label: string;
  status: FinanceRoleStatus;
  added: PermissionKey[];
}

export interface ApplyTreasuryResult {
  roles: TreasuryRoleResult[];
  founderTemplate: 'updated' | 'unchanged' | 'conflict' | 'elevation' | 'skipped';
}

/** Ajoute (jamais ne retire) les droits de trésorerie aux rôles Capitaine/Officier présents sur le serveur configuré et complète le modèle Fondateur. */
export async function applyTreasuryRoles(
  prisma: PrismaClient,
  p: { actor: RoleEditActor; liveRoles: readonly DiscordRoleData[]; guildId: string; includeFounderTemplate: boolean; ip?: string | null },
): Promise<ApplyTreasuryResult> {
  const results: TreasuryRoleResult[] = [];
  for (const role of FINANCE_ROLES) {
    const live = liveRole(p.liveRoles, p.guildId, role.id);
    if (!live) {
      const raw = p.liveRoles.find((x) => x.id === role.id);
      results.push({ id: role.id, label: role.label, status: raw?.managed ? 'managed' : 'absent', added: [] });
      continue;
    }
    await prisma.discordRole.upsert({
      where: { id: role.id },
      create: { id: role.id, name: live.name, color: live.color, position: live.position },
      update: { deletedAt: null },
    });
    const current = await heldBy(prisma, role.id);
    const requested = sortPermissions([...current, ...TREASURY_MANAGER_PERMISSIONS]);
    const res = await setRolePermissions(prisma, { actor: p.actor, roleId: role.id, requested, liveRoles: p.liveRoles, ip: p.ip ?? null });
    if (!res.ok) {
      results.push({ id: role.id, label: role.label, status: res.code === 'role_not_found' ? 'absent' : res.code, added: [] });
      continue;
    }
    if (res.change.add.length > 0) {
      await prisma.$transaction((tx) =>
        writeAudit(tx, {
          category: 'PERMISSIONS',
          action: 'treasury_role.applied',
          actorDiscordId: p.actor.discordId,
          actorName: p.actor.username,
          targetType: 'role',
          targetId: role.id,
          details: { roleName: live.name, added: res.change.add.length },
          ip: p.ip ?? null,
        }),
      );
    }
    results.push({ id: role.id, label: role.label, status: res.change.add.length > 0 ? 'applied' : 'unchanged', added: res.change.add });
  }

  let founderTemplate: ApplyTreasuryResult['founderTemplate'] = 'skipped';
  if (p.includeFounderTemplate) {
    const tpl = await prisma.permissionTemplate.findUnique({ where: { key: 'fondateur' } });
    const effective = effectiveTemplatePermissions('fondateur', tpl?.permissions);
    const requested = sortPermissions([...effective, ...TREASURY_FOUNDER_PERMISSIONS]);
    if (!tpl || requested.length === effective.length) {
      // Modèle non personnalisé : ses valeurs par défaut contiennent déjà tout le catalogue (donc les cinq droits).
      founderTemplate = 'unchanged';
    } else {
      const upd = await updateTemplate(prisma, {
        actor: p.actor,
        key: 'fondateur',
        expectedVersion: tpl.version,
        requested,
        ip: p.ip ?? null,
      });
      founderTemplate = upd.ok ? 'updated' : upd.code === 'conflict' ? 'conflict' : upd.code === 'elevation' ? 'elevation' : 'unchanged';
    }
  }
  return { roles: results, founderTemplate };
}
