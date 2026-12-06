import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import type { DiscordRoleData } from '../discord/types';
import { setRolePermissions, type RoleEditActor, type SetRolePermissionsResult } from '../admin/role-permissions';
import type { PermissionKey } from '../permissions/catalog';
import { computeEffectivePermissions } from '../permissions/evaluate';
import { diffPermissions, forbiddenChanges } from '../permissions/delegation';
import { lockPermissionWrites } from '../permissions/lock';
import {
  TEMPLATE_DEFINITIONS,
  defaultTemplatePermissions,
  effectiveTemplatePermissions,
  sortPermissions,
  validateTemplatePermissions,
  type TemplateKey,
} from '../permissions/templates';

export interface TemplateDto {
  key: TemplateKey;
  label: string;
  description: string;
  permissions: PermissionKey[];
  defaults: PermissionKey[];
  /** Vrai si l'administrateur a modifié le modèle par rapport aux valeurs par défaut. */
  customized: boolean;
  /** 0 = valeurs par défaut (jamais enregistré) ; sert au contrôle de concurrence. */
  version: number;
  /** Rôles Discord auxquels ce modèle a été appliqué, et si leurs droits correspondent encore exactement au modèle. */
  roles: { id: string; name: string; matches: boolean }[];
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

export async function listTemplates(prisma: PrismaClient): Promise<TemplateDto[]> {
  const [rows, roles] = await Promise.all([
    prisma.permissionTemplate.findMany(),
    prisma.discordRole.findMany({
      where: { templateKey: { not: null }, deletedAt: null },
      include: { permissions: { select: { permission: true } } },
      orderBy: [{ position: 'desc' }, { name: 'asc' }],
    }),
  ]);
  return TEMPLATE_DEFINITIONS.map((def) => {
    const row = rows.find((r) => r.key === def.key);
    const permissions = effectiveTemplatePermissions(def.key, row?.permissions);
    const defaults = defaultTemplatePermissions(def.key);
    return {
      ...def,
      permissions,
      defaults,
      customized: row ? !sameSet(permissions, defaults) : false,
      version: row?.version ?? 0,
      roles: roles
        .filter((r) => r.templateKey === def.key)
        .map((r) => ({ id: r.id, name: r.name, matches: sameSet(sortPermissions(r.permissions.map((g) => g.permission)), permissions) })),
    };
  });
}

export type UpdateTemplateResult =
  | { ok: true; permissions: PermissionKey[] }
  | { ok: false; code: 'invalid'; issues: string[] }
  | { ok: false; code: 'conflict' }
  | { ok: false; code: 'elevation'; permissions: PermissionKey[] };

/**
 * Modifie un modèle (le fondateur le personnalise). Anti-élévation : on ne peut ajouter ou retirer que des permissions que
 * l'on détient soi-même ; modification concurrente refusée (version) ; journalisé dans la même transaction.
 * Modifier un modèle ne change AUCUN rôle : seule une application explicite (`applyTemplateToRole`) copie ses droits.
 */
export async function updateTemplate(
  prisma: PrismaClient,
  p: { actor: RoleEditActor; key: TemplateKey; expectedVersion: number; requested: readonly string[]; ip?: string | null },
): Promise<UpdateTemplateResult> {
  const issues = validateTemplatePermissions(p.key, p.requested);
  if (issues.length > 0) return { ok: false, code: 'invalid', issues };
  const requested = sortPermissions(p.requested);

  return prisma.$transaction(async (tx) => {
    await lockPermissionWrites(tx);
    const row = await tx.permissionTemplate.findUnique({ where: { key: p.key } });
    if ((row?.version ?? 0) !== p.expectedVersion) return { ok: false, code: 'conflict' } as const;

    const grants = await tx.rolePermission.findMany({
      where: { roleId: { in: [...p.actor.roleIds] }, role: { deletedAt: null } },
      select: { roleId: true, permission: true },
    });
    const actorPerms = computeEffectivePermissions({ roleIds: p.actor.roleIds, grants, isOwner: p.actor.isOwner });
    const change = diffPermissions(effectiveTemplatePermissions(p.key, row?.permissions), requested);
    const forbidden = forbiddenChanges(change, actorPerms);
    const base = {
      category: 'PERMISSIONS' as const,
      actorDiscordId: p.actor.discordId,
      actorName: p.actor.username,
      targetType: 'template',
      targetId: p.key,
      ip: p.ip ?? null,
    };
    if (forbidden.length > 0) {
      await writeAudit(tx, { ...base, action: 'template.escalation_blocked', details: { permissions: forbidden } });
      return { ok: false, code: 'elevation', permissions: forbidden } as const;
    }

    if (row) {
      await tx.permissionTemplate.update({
        where: { key: p.key },
        data: { permissions: requested, version: row.version + 1, updatedBy: p.actor.discordId },
      });
    } else {
      await tx.permissionTemplate.create({ data: { key: p.key, permissions: requested, version: 1, updatedBy: p.actor.discordId } });
    }
    await writeAudit(tx, { ...base, action: 'template.updated', details: { added: change.add, removed: change.remove } });
    return { ok: true, permissions: requested } as const;
  });
}

export type ApplyTemplateResult =
  | { ok: true; role: { id: string; name: string }; change: { add: PermissionKey[]; remove: PermissionKey[] } }
  | Exclude<SetRolePermissionsResult, { ok: true }>;

/**
 * Applique un modèle à un rôle Discord EXISTANT (jamais créé ici) : `merge` ajoute les permissions du modèle à celles du rôle,
 * `replace` fait correspondre le rôle exactement au modèle. L'écriture passe par `setRolePermissions` : hiérarchie
 * (position Discord lue en direct), anti-élévation, auto-modification, audit — aucune règle n'est contournée.
 */
export async function applyTemplateToRole(
  prisma: PrismaClient,
  p: {
    actor: RoleEditActor;
    key: TemplateKey;
    roleId: string;
    mode: 'merge' | 'replace';
    liveRoles: readonly DiscordRoleData[];
    ip?: string | null;
  },
): Promise<ApplyTemplateResult> {
  const [row, current] = await Promise.all([
    prisma.permissionTemplate.findUnique({ where: { key: p.key } }),
    prisma.rolePermission.findMany({ where: { roleId: p.roleId }, select: { permission: true } }),
  ]);
  const template = effectiveTemplatePermissions(p.key, row?.permissions);
  const requested = p.mode === 'replace' ? template : sortPermissions([...current.map((c) => c.permission), ...template]);

  const result = await setRolePermissions(prisma, {
    actor: p.actor,
    roleId: p.roleId,
    requested,
    liveRoles: p.liveRoles,
    ip: p.ip ?? null,
  });
  if (!result.ok) return result;

  await prisma.$transaction(async (tx) => {
    await tx.discordRole.update({ where: { id: p.roleId }, data: { templateKey: p.key, templateAppliedAt: new Date() } });
    await writeAudit(tx, {
      category: 'PERMISSIONS',
      action: 'template.applied',
      actorDiscordId: p.actor.discordId,
      actorName: p.actor.username,
      targetType: 'role',
      targetId: p.roleId,
      details: { template: p.key, mode: p.mode, roleName: result.role.name },
      ip: p.ip ?? null,
    });
  });
  return { ok: true, role: result.role, change: result.change };
}
