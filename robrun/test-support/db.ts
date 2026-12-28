import { ensureDefaultCategories } from '@robrun/core';
import { createPrisma, type PrismaClient } from '@robrun/db';

/** Clé d'attestation des tests (la base de test en reçoit la même copie à chaque remise à zéro). */
export const TEST_ATTEST_KEY = 'test-attestation-key-0123456789abcdef';

let prisma: PrismaClient | undefined;

export function testPrisma(): PrismaClient {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !/test/i.test(new URL(url).pathname)) throw new Error('TEST_DATABASE_URL invalide');
  prisma ??= createPrisma(url);
  return prisma;
}

/**
 * Connexion du rôle PostgreSQL du BOT (`robrun_bot`) quand `TEST_BOT_DATABASE_URL` est défini ; sinon le propriétaire de test.
 * Sert à exécuter le moteur d'automatisation avec les VRAIS privilèges du bot.
 */
let botClient: PrismaClient | undefined;
export function botPrisma(): PrismaClient {
  const url = process.env.TEST_BOT_DATABASE_URL;
  if (!url) return testPrisma();
  if (!/test/i.test(new URL(url).pathname)) throw new Error('TEST_BOT_DATABASE_URL invalide');
  botClient ??= createPrisma(url);
  return botClient;
}

export async function resetDb(): Promise<void> {
  await testPrisma().$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog","ContributionRevision","Contribution","PermissionTemplate","RateLimitBucket","RolePermission","DiscordRole","Session","User","Announcement","AnnouncementRole","AnnouncementDiscord","AnnouncementDiscordSettings","SiteSettings","BotHeartbeat","DiscordCommandSetting","DiscordCommandRegistration","DiscordPendingAction","TreasuryEntryRevision","TreasuryReconciliation","TreasuryEntry","TreasuryInitialization","TreasuryCategory","DiscordTreasuryPending","PrivacyRequestApproval","PrivacyRequest","PrivacyLog","PrivacyExclusion","PrivacySettings","ClanEvent","ClanEventRole","ClanEventParticipation","ClanEventDiscord","ClanEventReminder","ClanEventNotice","ClanEventSettings","WipeRequest","GameSession","FinancialNotification","FinancialNotificationSettings","AutomationConfig","AutomationSmart","AutomationWorkshopTemplate","AutomationWaiver","AutomationRun","AutomationItemMark","TechnicalIncident","ContributionGoal","IntelCache","IntelSample","IntelServer","ClanServer","ReminderSettings","ReminderDelivery","ReminderOptOut","AssistantFeedback","AssistantMessage","AssistantConversation","AssistantPreference","AssistantQuestionLog","AssistantSettings","WipeDeparture","WipeSettings","AcademyModule","AcademyProgress","AcademyFavorite","AcademyContribution","KnowledgeChange","BackupRecord","LlmUsage","LlmSettings","AssistantDiscordMemory","GameAsset","ProgressionSettings","XpRuleOverride","SeasonResult","Season","ProgressionProfile","XpEvent","TrophyAward","ChallengeCompletion","Challenge","CollectiveGoal","ProgressionNotice","Squad","Mission","CommandSettings","IdentityProfile","IdentityCosmeticOverride","DiscordCenterMessage","DiscordCenterDraft","DiscordCenterSettings","DiscordCenterEvent","DiscordCenterPref","DiscordScheduledAnnouncement","ModerationReason","ModerationCase","ModerationReport","ManagerSettings","ManagerAction","StructureBackup","WelcomeConfig","OnboardingProgress","TicketEvent","Ticket","TicketCategory","RecruitmentConfig","ApplicationNote","Application","TempVoiceConfig","TempVoiceChannel","CommunityStatDaily","AutopilotSettings","AutopilotSnapshot","AutopilotDecision","AutopilotFinding" RESTART IDENTITY CASCADE',
  );
  // Comme en production (la migration insère les catégories par défaut) : les catégories proposées existent dans toute base de test vide.
  await ensureDefaultCategories(testPrisma());
  await testPrisma().$executeRawUnsafe(`SELECT public.robrun_privacy_set_key('${TEST_ATTEST_KEY}')`);
  await testPrisma().$executeRawUnsafe(`INSERT INTO "PrivacySettings" ("id") VALUES ('privacy') ON CONFLICT DO NOTHING`);
  await testPrisma().$executeRawUnsafe(`INSERT INTO "ClanEventSettings" ("id") VALUES ('events') ON CONFLICT DO NOTHING`);
  await testPrisma().$executeRawUnsafe(`INSERT INTO "AutopilotSettings" ("id") VALUES ('autopilot') ON CONFLICT DO NOTHING`);
  // Comme la migration de la phase 8 : toute base compte une session de jeu ACTIVE.
  await testPrisma().$executeRawUnsafe(
    `INSERT INTO "GameSession" ("id","number","name","serverName","status","startedAt") VALUES ('session-initiale',1,'Session 1','Serveur actuel','ACTIVE',now()) ON CONFLICT DO NOTHING`,
  );
}
