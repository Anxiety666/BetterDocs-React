import 'server-only';
import { diffPermissions, forbiddenChanges, isPermissionKey, isSnowflake, syncAllRoles, writeAudit, DiscordApiError, DiscordUnavailableError, type PermissionKey } from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { CURSOR_PATTERN, describeUserPermissions, listAuditEntries, listRolesWithGrants, parseAuditCategory, searchUsers } from '../services/admin';

const MAX_BODY_BYTES = 8 * 1024;

const ADMIN_AREA = ['admin.access', 'permissions.manage'] as const satisfies readonly PermissionKey[];

/** GET /api/admin/roles */
export async function handleListRoles(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ADMIN_AREA, userLimit: { name: 'roles', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({ roles: await listRolesWithGrants(deps.prisma) });
}

/** POST /api/admin/roles/sync — actualisation immédiate des rôles depuis Discord (en plus du bot). */
export async function handleSyncRoles(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ADMIN_AREA, mutate: true, userLimit: { name: 'roles-sync', limit: 3, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  try {
    const roles = await deps.discord.getGuildRoles(deps.config.guildId);
    const stats = await syncAllRoles(deps.prisma, deps.config.guildId, roles);
    await writeAudit(deps.prisma, { category: 'PERMISSIONS', action: 'roles.sync_requested', actorDiscordId: g.ctx.user.discordId, actorName: g.ctx.user.username, details: stats, ip: g.ip });
    return jsonResponse({ roles: await listRolesWithGrants(deps.prisma), stats });
  } catch (err) {
    if (err instanceof DiscordUnavailableError || err instanceof DiscordApiError) {
      deps.logger.warn('Synchronisation des rôles impossible', { error: err });
      return apiError(502, 'discord_indisponible', 'Discord est injoignable : les rôles n’ont pas pu être actualisés.');
    }
    throw err;
  }
}

const bodySchema = z.object({ permissions: z.array(z.string().max(64)).max(200) }).strict();

/** PUT /api/admin/roles/{roleId}/permissions — remplace l'ensemble des permissions d'un rôle. */
export async function handleSetRolePermissions(deps: Deps, req: Request, roleId: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: ADMIN_AREA, mutate: true, userLimit: { name: 'perm-write', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;

  if (!isSnowflake(roleId)) return apiError(400, 'requete_invalide', 'Identifiant de rôle invalide.');
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return apiError(415, 'type_non_supporte', 'Le corps doit être au format JSON.');
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return apiError(413, 'corps_trop_volumineux', 'Corps de requête trop volumineux.');
  let parsed: z.infer<typeof bodySchema>;
  try {
    parsed = bodySchema.parse(JSON.parse(raw));
  } catch {
    return apiError(400, 'requete_invalide', 'Corps de requête invalide.');
  }
  // Validation stricte : toute clé hors catalogue rejette la requête entière.
  const unknown = parsed.permissions.filter((p) => !isPermissionKey(p));
  if (unknown.length > 0) return apiError(422, 'permission_inconnue', 'Permission inconnue du catalogue.');
  const requested = [...new Set(parsed.permissions)] as PermissionKey[];

  const role = await deps.prisma.discordRole.findFirst({ where: { id: roleId, deletedAt: null }, include: { permissions: true } });
  if (!role) return apiError(404, 'role_introuvable', 'Ce rôle n’existe pas (ou plus) sur le serveur Discord.');

  const change = diffPermissions(role.permissions.map((p) => p.permission), requested);
  // Anti-élévation de privilèges : uniquement ce que l'acteur détient lui-même.
  const forbidden = forbiddenChanges(change, g.ctx.permissions);
  if (forbidden.length > 0) {
    await writeAudit(deps.prisma, {
      category: 'PERMISSIONS',
      action: 'permission.escalation_blocked',
      actorDiscordId: g.ctx.user.discordId,
      actorName: g.ctx.user.username,
      targetType: 'role',
      targetId: roleId,
      details: { roleName: role.name, permissions: forbidden },
      ip: g.ip,
    });
    return apiError(403, 'elevation_interdite', 'Vous ne pouvez accorder ou retirer que des permissions que vous détenez vous-même.');
  }

  if (change.add.length + change.remove.length > 0) {
    await deps.prisma.$transaction(async (tx) => {
      if (change.remove.length) await tx.rolePermission.deleteMany({ where: { roleId, permission: { in: change.remove } } });
      if (change.add.length) {
        await tx.rolePermission.createMany({ data: change.add.map((permission) => ({ roleId, permission, grantedById: g.ctx.user.discordId })), skipDuplicates: true });
      }
      const base = { category: 'PERMISSIONS' as const, actorDiscordId: g.ctx.user.discordId, actorName: g.ctx.user.username, targetType: 'role', targetId: roleId, ip: g.ip };
      for (const permission of change.add) await writeAudit(tx, { ...base, action: 'permission.granted', details: { permission, roleName: role.name } });
      for (const permission of change.remove) await writeAudit(tx, { ...base, action: 'permission.revoked', details: { permission, roleName: role.name } });
    });
  }
  const roles = await listRolesWithGrants(deps.prisma);
  return jsonResponse({ role: roles.find((r) => r.id === roleId) ?? null, changes: change });
}

const searchSchema = z.object({ q: z.string().trim().min(1).max(64) });

/** GET /api/admin/users?q= */
export async function handleSearchUsers(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ADMIN_AREA, userLimit: { name: 'user-search', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const parsed = searchSchema.safeParse({ q: new URL(req.url).searchParams.get('q') ?? '' });
  if (!parsed.success) return apiError(400, 'requete_invalide', 'Terme de recherche invalide (1 à 64 caractères).');
  return jsonResponse({ users: await searchUsers(deps.prisma, parsed.data.q) });
}

/** GET /api/admin/users/{discordId}/permissions */
export async function handleUserPermissions(deps: Deps, req: Request, discordId: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: ADMIN_AREA, userLimit: { name: 'user-perms', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!isSnowflake(discordId)) return apiError(400, 'requete_invalide', 'Identifiant Discord invalide.');
  const view = await describeUserPermissions(deps, discordId);
  if (!view) return apiError(404, 'utilisateur_introuvable', "Aucun membre connu avec cet identifiant (il ne s'est jamais connecté et n'a pas été vu par le bot).");
  return jsonResponse({ user: view });
}

/** GET /api/admin/audit?categorie=&curseur= */
export async function handleListAudit(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['admin.access', 'audit.view'], userLimit: { name: 'audit', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const p = new URL(req.url).searchParams;
  const cursor = p.get('curseur');
  if (cursor && !CURSOR_PATTERN.test(cursor)) return apiError(400, 'requete_invalide', 'Curseur invalide.');
  const category = parseAuditCategory(p.get('categorie'));
  if (p.get('categorie') && !category) return apiError(400, 'requete_invalide', 'Catégorie invalide.');
  return jsonResponse(await listAuditEntries(deps.prisma, { category, cursor }));
}
