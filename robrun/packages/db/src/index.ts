import { PrismaClient } from '@prisma/client';

export { Prisma, PrismaClient } from '@prisma/client';
export type { AnnouncementImportance, AnnouncementDiscordStatus } from '@prisma/client';
export type {
  User,
  Session,
  DiscordRole,
  RolePermission,
  AuditLog,
  Announcement,
  AnnouncementRole,
  AnnouncementDiscord,
  SiteSettings,
  BotHeartbeat,
  ReminderSettings,
} from '@prisma/client';

/** Client Prisma partagé (singleton par processus, y compris en rechargement à chaud). */
const globalForPrisma = globalThis as unknown as { __robrunPrisma?: PrismaClient };

export function getPrisma(): PrismaClient {
  globalForPrisma.__robrunPrisma ??= new PrismaClient({
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['error', 'warn'],
  });
  return globalForPrisma.__robrunPrisma;
}

/** `silent` : aucun journal Prisma (le diagnostic `npm run doctor` présente lui-même des messages clairs). */
export function createPrisma(databaseUrl: string, options: { silent?: boolean } = {}): PrismaClient {
  return new PrismaClient({ datasourceUrl: databaseUrl, log: options.silent ? [] : ['error'] });
}

/** Type accepté par les services : client complet ou client de transaction. */
export type Db = PrismaClient | Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;
