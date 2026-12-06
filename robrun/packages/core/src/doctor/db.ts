import type { PrismaClient } from '@robrun/db';
import type { DoctorDb } from './types';

/** Implémentation Prisma de l'accès base du diagnostic (lecture seule). */
export function prismaDoctorDb(prisma: PrismaClient): DoctorDb {
  return {
    async ping() {
      await prisma.$queryRaw`SELECT 1`;
    },
    async existingTables() {
      const rows = await prisma.$queryRaw<
        { table_name: string }[]
      >`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`;
      return rows.map((r) => r.table_name);
    },
    async hasAuditTrigger() {
      const rows = await prisma.$queryRaw<
        { n: number }[]
      >`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'AuditLog_append_only' AND NOT tgisinternal`;
      return (rows[0]?.n ?? 0) > 0;
    },
    async commandRegistration() {
      const row = await prisma.discordCommandRegistration.findUnique({ where: { id: 'guild' } });
      return row ? { status: row.status, registeredAt: row.registeredAt, commandCount: row.commandCount, lastError: row.lastError } : null;
    },
    async counts() {
      const [roles, users, last] = await Promise.all([
        prisma.discordRole.count({ where: { deletedAt: null } }),
        prisma.user.count(),
        prisma.user.aggregate({ _max: { rolesVerifiedAt: true } }),
      ]);
      return { roles, users, lastVerifiedAt: last._max.rolesVerifiedAt };
    },
  };
}
