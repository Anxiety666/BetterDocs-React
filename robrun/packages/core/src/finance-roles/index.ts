import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { setRolePermissions, type RoleEditActor } from '../admin/role-permissions';
import type { DiscordRoleData } from '../discord/types';
import { FINANCE_MANAGER_PERMISSIONS, FINANCE_READER_PERMISSIONS, sortPermissions } from '../permissions/templates';
import { getPermissionDefinition, isPermissionKey, type PermissionKey } from '../permissions/catalog';

/**
 * Rôles Discord RÉELS autorisés à gérer les finances du clan. Seuls ces deux identifiants sont reconnus (jamais un nom de rôle) ;
 * ils reçoivent EXACTEMENT les mêmes permissions financières. Ces valeurs sont des identifiants publics Discord, pas des secrets.
 */
export const FINANCE_ROLES = [
  { id: '1571924444367028272', label: 'Capitaine' },
  { id: '1571926147065847938', label: 'Officier' },
] as const;

export type FinanceRoleStatus = 'applied' | 'unchanged' | 'absent' | 'managed' | 'hierarchy' | 'elevation' | 'self_impact' | 'incompatible';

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
export function liveRole(liveRoles: readonly DiscordRoleData[], guildId: string, id: string): DiscordRoleData | null {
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

// ------------------------------------------------------------------------------------------------------ rôle « Recrue »

/**
 * Rôle Discord RÉEL « Recrue » (phase 3.1) : consultation seule des finances du clan. Identifié par son identifiant uniquement.
 * Les permissions sont ADDITIVES : un membre qui cumule « Recrue » et un rôle financier supérieur garde tous les droits de ce dernier
 * (« Recrue » n'est jamais un refus prioritaire : le calcul des droits ne connaît que l'union des octrois).
 */
export const RECRUIT_ROLE = { id: '1571926243769581578', label: 'Recrue' } as const;

/**
 * Permissions du rôle Recrue LUI-MÊME qui sont incompatibles avec une consultation stricte : toute permission hors du jeu de la Recrue
 * qui écrit/administre (`kind` ≠ consultation) OU qui expose des données internes (permission sensible : historique détaillé,
 * détail des membres, audit, configuration, état du bot…). Les permissions de consultation ordinaires (annonces, « mon profil ») sont tolérées.
 */
export function incompatibleRecruitPermissions(held: Iterable<string>): PermissionKey[] {
  const allowed = new Set<string>(FINANCE_READER_PERMISSIONS);
  const out: PermissionKey[] = [];
  for (const k of held) {
    if (!isPermissionKey(k) || allowed.has(k)) continue;
    const def = getPermissionDefinition(k);
    if (def?.kind !== 'view' || def.sensitive) out.push(k);
  }
  return sortPermissions(out);
}

export interface RecruitRoleReport extends FinanceRoleReport {
  /** Permissions que le rôle doit porter (lecture seule). */
  expected: PermissionKey[];
  /** Permissions déjà attribuées au rôle Recrue et incompatibles avec la lecture seule (à retirer sur confirmation). */
  incompatible: PermissionKey[];
}

export async function inspectRecruitRole(
  prisma: PrismaClient,
  p: { liveRoles: readonly DiscordRoleData[]; guildId: string },
): Promise<RecruitRoleReport> {
  const live = liveRole(p.liveRoles, p.guildId, RECRUIT_ROLE.id);
  const held = (await prisma.rolePermission.findMany({ where: { roleId: RECRUIT_ROLE.id }, select: { permission: true } })).map(
    (g) => g.permission,
  );
  const have = new Set(held);
  return {
    id: RECRUIT_ROLE.id,
    label: RECRUIT_ROLE.label,
    discordName: live?.name ?? null,
    inGuild: live !== null,
    missing: live ? FINANCE_READER_PERMISSIONS.filter((k) => !have.has(k)) : [],
    expected: [...FINANCE_READER_PERMISSIONS],
    incompatible: live ? incompatibleRecruitPermissions(held) : [],
  };
}

export interface RecruitApplyResult {
  id: string;
  label: string;
  status: FinanceRoleStatus;
  added: PermissionKey[];
  removed: PermissionKey[];
  /** Pour le statut « incompatible » : permissions à retirer (avec confirmation) avant toute application. */
  incompatible: PermissionKey[];
}

/**
 * Applique la lecture seule au rôle Recrue, UNIQUEMENT s'il existe sur le serveur configuré (vérifié en direct). Passe par `setRolePermissions`
 * (hiérarchie, anti-élévation, auto-impact, verrou, audit). Si le rôle porte déjà des permissions incompatibles :
 *  - sans `removeIncompatible` → REFUS (statut « incompatible », rien n'est modifié) : le fondateur doit confirmer leur retrait ;
 *  - avec `removeIncompatible` → elles sont retirées et les permissions de lecture ajoutées dans la même transaction.
 * Un rôle Recrue ne conserve donc jamais d'écriture après application. Les autres permissions du rôle sont conservées.
 */
export async function applyRecruitRole(
  prisma: PrismaClient,
  p: { actor: RoleEditActor; liveRoles: readonly DiscordRoleData[]; guildId: string; removeIncompatible: boolean; ip?: string | null },
): Promise<RecruitApplyResult> {
  const base = { id: RECRUIT_ROLE.id, label: RECRUIT_ROLE.label, added: [], removed: [], incompatible: [] };
  const live = liveRole(p.liveRoles, p.guildId, RECRUIT_ROLE.id);
  if (!live) {
    const raw = p.liveRoles.find((x) => x.id === RECRUIT_ROLE.id);
    return { ...base, status: raw?.managed ? 'managed' : 'absent' };
  }
  await prisma.discordRole.upsert({
    where: { id: RECRUIT_ROLE.id },
    create: { id: RECRUIT_ROLE.id, name: live.name, color: live.color, position: live.position },
    update: { deletedAt: null },
  });
  const current = (await prisma.rolePermission.findMany({ where: { roleId: RECRUIT_ROLE.id }, select: { permission: true } }))
    .map((c) => c.permission)
    .filter(isPermissionKey);
  const incompatible = incompatibleRecruitPermissions(current);
  if (incompatible.length > 0 && !p.removeIncompatible) return { ...base, status: 'incompatible', incompatible };
  const kept = current.filter((k) => !incompatible.includes(k));
  const requested = sortPermissions([...kept, ...FINANCE_READER_PERMISSIONS]);
  const res = await setRolePermissions(prisma, {
    actor: p.actor,
    roleId: RECRUIT_ROLE.id,
    requested,
    liveRoles: p.liveRoles,
    ip: p.ip ?? null,
  });
  if (!res.ok) return { ...base, status: res.code === 'role_not_found' ? 'absent' : res.code };
  const { add, remove } = res.change;
  if (add.length + remove.length > 0) {
    await prisma.$transaction(async (tx) => {
      await writeAudit(tx, {
        category: 'PERMISSIONS',
        action: 'finance_role.recruit_applied',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'role',
        targetId: RECRUIT_ROLE.id,
        details: { roleName: live.name, added: add.length, removed: remove.length },
        ip: p.ip ?? null,
      });
    });
  }
  return { ...base, status: add.length + remove.length > 0 ? 'applied' : 'unchanged', added: add, removed: remove };
}
