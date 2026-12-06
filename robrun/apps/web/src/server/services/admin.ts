import 'server-only';
import {
  AUDIT_CATEGORIES,
  canManageRole,
  topRolePosition,
  PERMISSION_KEYS,
  computeEffectivePermissions,
  explainPermissions,
  isPermissionKey,
  isPrincipalAdmin,
  isSnowflake,
  refreshMemberFromDiscord,
  type AuditCategory,
  type PermissionKey,
} from '@robrun/core';
import type { PrismaClient } from '@robrun/db';
import type { Deps } from '../deps';

export interface RoleView {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
  permissions: PermissionKey[];
  /** Indication d'affichage : l'acteur peut-il modifier ce rôle ? (la décision réelle est reprise côté serveur à chaque écriture.) */
  editable: boolean;
}

export async function listRolesWithGrants(
  prisma: PrismaClient,
  viewer?: { roleIds: readonly string[]; isOwner: boolean },
): Promise<RoleView[]> {
  const roles = await prisma.discordRole.findMany({
    where: { deletedAt: null },
    include: { permissions: { select: { permission: true } } },
    orderBy: [{ position: 'desc' }, { name: 'asc' }],
  });
  const positions = new Map(roles.map((r) => [r.id, r.position]));
  const top = viewer ? topRolePosition(viewer.roleIds, positions) : Number.NEGATIVE_INFINITY;
  return roles.map((r) => ({
    editable: Boolean(viewer) && canManageRole({ actorIsOwner: viewer!.isOwner, actorTopPosition: top, targetPosition: r.position }),
    id: r.id,
    name: r.name,
    color: r.color,
    position: r.position,
    managed: r.managed,
    permissions: r.permissions
      .map((p) => p.permission)
      .filter(isPermissionKey)
      .sort(),
  }));
}

export interface UserHit {
  discordId: string;
  username: string;
  globalName: string | null;
  inGuild: boolean;
}

export async function searchUsers(prisma: PrismaClient, q: string): Promise<UserHit[]> {
  const query = q.trim();
  if (!query) return [];
  const rows = await prisma.user.findMany({
    where: isSnowflake(query)
      ? { discordId: query }
      : { OR: [{ username: { contains: query, mode: 'insensitive' } }, { globalName: { contains: query, mode: 'insensitive' } }] },
    select: { discordId: true, username: true, globalName: true, inGuild: true },
    orderBy: { username: 'asc' },
    take: 20,
  });
  return rows;
}

export interface UserPermissionsView {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  inGuild: boolean;
  isOwner: boolean;
  rolesVerifiedAt: string | null;
  roles: { id: string; name: string; color: number }[];
  permissions: { key: PermissionKey; viaOwner: boolean; roleNames: string[] }[];
}

/**
 * Permissions effectives d'un membre. L'état est rafraîchi auprès de Discord s'il est plus ancien que la fraîcheur
 * « sensible » (échec toléré : on affiche alors la date de dernière vérification).
 */
export async function describeUserPermissions(deps: Deps, discordId: string): Promise<UserPermissionsView | null> {
  let user = await deps.prisma.user.findUnique({ where: { discordId } });
  if (!user) return null;
  const age = user.rolesVerifiedAt ? (deps.now().getTime() - user.rolesVerifiedAt.getTime()) / 1000 : Infinity;
  if (user.inGuild && age > deps.config.sensitiveMaxAgeSeconds) {
    const r = await refreshMemberFromDiscord(deps.prisma, deps.discord, deps.config.guildId, discordId);
    if (r.status === 'member') user = r.user;
    else if (r.status === 'left') user = (await deps.prisma.user.findUnique({ where: { discordId } })) ?? user;
  }
  const roles = user.roleIds.length
    ? await deps.prisma.discordRole.findMany({ where: { id: { in: user.roleIds }, deletedAt: null }, orderBy: { position: 'desc' } })
    : [];
  const grants = user.roleIds.length
    ? await deps.prisma.rolePermission.findMany({
        where: { roleId: { in: user.roleIds }, role: { deletedAt: null } },
        select: { roleId: true, permission: true },
      })
    : [];
  const isOwner = isPrincipalAdmin(deps.config.adminDiscordUserIds, user.discordId) && user.inGuild;
  const input = { roleIds: user.inGuild ? user.roleIds : [], grants: user.inGuild ? grants : [], isOwner };
  const effective = computeEffectivePermissions(input);
  const why = explainPermissions(input);
  const names = new Map(roles.map((r) => [r.id, r.name]));
  return {
    discordId: user.discordId,
    username: user.username,
    globalName: user.globalName,
    avatar: user.avatar,
    inGuild: user.inGuild,
    isOwner,
    rolesVerifiedAt: user.rolesVerifiedAt?.toISOString() ?? null,
    roles: roles.map((r) => ({ id: r.id, name: r.name, color: r.color })),
    permissions: PERMISSION_KEYS.filter((k) => effective.has(k)).map((key) => ({
      key,
      viaOwner: why.get(key)?.viaOwner ?? false,
      roleNames: (why.get(key)?.roleIds ?? []).map((id) => names.get(id) ?? id),
    })),
  };
}

// ------------------------------------------------------------------------- audit

export interface AuditEntryView {
  id: string;
  createdAt: string;
  category: string;
  action: string;
  actorDiscordId: string | null;
  actorName: string | null;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
}

export function parseAuditCategory(value: string | null | undefined): AuditCategory | null {
  return (AUDIT_CATEGORIES as readonly string[]).includes(value ?? '') ? (value as AuditCategory) : null;
}

export async function listAuditEntries(
  prisma: PrismaClient,
  opts: { category?: AuditCategory | null; cursor?: string | null; limit?: number },
): Promise<{ entries: AuditEntryView[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const rows = await prisma.auditLog.findMany({
    where: opts.category ? { category: opts.category } : undefined,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, limit);
  return {
    entries: page.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      category: r.category,
      action: r.action,
      actorDiscordId: r.actorDiscordId,
      actorName: r.actorName,
      targetType: r.targetType,
      targetId: r.targetId,
      details: r.details,
    })),
    nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
  };
}

export const CURSOR_PATTERN = /^c[a-z0-9]{20,32}$/;
