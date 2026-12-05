import type { Db, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import type { DiscordRoleData } from '../discord/types';
import { lockPermissionWrites } from '../permissions/lock';

/** Crée ou met à jour un rôle (création, renommage, couleur, position). Un rôle « supprimé » qui réapparaît est réactivé. */
export async function upsertRole(db: Db, role: DiscordRoleData): Promise<void> {
  const existing = await db.discordRole.findUnique({ where: { id: role.id } });
  await db.discordRole.upsert({
    where: { id: role.id },
    create: { id: role.id, name: role.name, color: role.color, position: role.position, managed: role.managed },
    update: { name: role.name, color: role.color, position: role.position, managed: role.managed, deletedAt: null },
  });
  if (existing && existing.name !== role.name) {
    await writeAudit(db, {
      category: 'SYNC',
      action: 'role.renamed',
      targetType: 'role',
      targetId: role.id,
      details: { from: existing.name, to: role.name },
    });
  }
}

/**
 * Suppression d'un rôle Discord : le rôle est conservé en historique (marqué supprimé), ses permissions sont
 * retirées et il est ôté du cache de rôles de chaque membre. Idempotent.
 */
export async function handleRoleDeleted(prisma: PrismaClient, roleId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockPermissionWrites(tx); // sérialisé avec les modifications d'octrois (pas d'octroi recréé pour un rôle supprimé)
    const role = await tx.discordRole.findUnique({ where: { id: roleId }, include: { permissions: true } });
    if (!role) return;
    const removed = role.permissions.map((p) => p.permission);
    await tx.rolePermission.deleteMany({ where: { roleId } });
    await tx.$executeRaw`UPDATE "User" SET "roleIds" = array_remove("roleIds", ${roleId}) WHERE ${roleId} = ANY("roleIds")`;
    if (role.deletedAt === null) {
      await tx.discordRole.update({ where: { id: roleId }, data: { deletedAt: new Date() } });
      await writeAudit(tx, {
        category: 'SYNC',
        action: 'role.deleted',
        targetType: 'role',
        targetId: roleId,
        details: { name: role.name, permissionsRemoved: removed },
      });
    }
  });
}

/**
 * Synchronisation complète de la liste des rôles (réconciliation) : upsert de chaque rôle et suppression
 * logique de ceux qui n'existent plus côté Discord. `@everyone` (même ID que le serveur) est ignoré.
 */
export async function syncAllRoles(
  prisma: PrismaClient,
  guildId: string,
  roles: DiscordRoleData[],
): Promise<{ upserted: number; deleted: number }> {
  const live = roles.filter((r) => r.id !== guildId);
  if (live.length === 0 && roles.length === 0) {
    // Une liste totalement vide est suspecte (erreur d'API) : on ne supprime rien.
    return { upserted: 0, deleted: 0 };
  }
  for (const role of live) await upsertRole(prisma, role);
  const liveIds = new Set(live.map((r) => r.id));
  const known = await prisma.discordRole.findMany({ where: { deletedAt: null }, select: { id: true } });
  let deleted = 0;
  for (const { id } of known) {
    if (!liveIds.has(id)) {
      await handleRoleDeleted(prisma, id);
      deleted++;
    }
  }
  return { upserted: live.length, deleted };
}
