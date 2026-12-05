import 'server-only';
import type { PrismaClient } from '@robrun/db';

export async function getUserRoles(prisma: PrismaClient, roleIds: string[]) {
  if (roleIds.length === 0) return [];
  return prisma.discordRole.findMany({
    where: { id: { in: roleIds }, deletedAt: null },
    select: { id: true, name: true, color: true, position: true },
    orderBy: { position: 'desc' },
  });
}
