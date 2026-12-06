import { createPrisma, type PrismaClient } from '@robrun/db';

let prisma: PrismaClient | undefined;

export function testPrisma(): PrismaClient {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !/test/i.test(new URL(url).pathname)) throw new Error('TEST_DATABASE_URL invalide');
  prisma ??= createPrisma(url);
  return prisma;
}

export async function resetDb(): Promise<void> {
  await testPrisma().$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog","ContributionRevision","Contribution","PermissionTemplate","RateLimitBucket","RolePermission","DiscordRole","Session","User","Announcement","AnnouncementRole","SiteSettings","BotHeartbeat","DiscordCommandSetting","DiscordCommandRegistration","DiscordPendingAction" RESTART IDENTITY CASCADE',
  );
}
