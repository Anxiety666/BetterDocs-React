-- Phase 2 — profils des membres, annonces internes, réglages d'affichage, état du bot.
-- Migration ADDITIVE : aucune table ni colonne existante n'est modifiée ou supprimée, aucune donnée n'est touchée.

-- CreateEnum
CREATE TYPE "AnnouncementImportance" AS ENUM ('INFO', 'IMPORTANT', 'URGENT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "bio" TEXT,
ADD COLUMN     "joinedGuildAt" TIMESTAMP(3),
ADD COLUMN     "robPseudo" TEXT;

-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "importance" "AnnouncementImportance" NOT NULL DEFAULT 'INFO',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "publishAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementRole" (
    "announcementId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    CONSTRAINT "AnnouncementRole_pkey" PRIMARY KEY ("announcementId","roleId")
);

-- CreateTable
CREATE TABLE "SiteSettings" (
    "id" TEXT NOT NULL DEFAULT 'site',
    "displayName" TEXT NOT NULL DEFAULT 'ROB RUN',
    "primaryColor" TEXT NOT NULL DEFAULT '#c0392b',
    "welcomeMessage" TEXT NOT NULL DEFAULT '',
    "serverDescription" TEXT NOT NULL DEFAULT '',
    "logoData" BYTEA,
    "logoMime" TEXT,
    "logoVersion" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotHeartbeat" (
    "id" TEXT NOT NULL DEFAULT 'bot',
    "beatAt" TIMESTAMPTZ(3) NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "gatewayConnected" BOOLEAN NOT NULL DEFAULT false,
    "version" TEXT NOT NULL,
    "lastSyncAt" TIMESTAMPTZ(3),
    "lastSyncOkAt" TIMESTAMPTZ(3),
    "lastSyncError" TEXT,

    CONSTRAINT "BotHeartbeat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Announcement_archivedAt_publishAt_idx" ON "Announcement"("archivedAt", "publishAt");

-- CreateIndex
CREATE INDEX "Announcement_pinned_publishAt_idx" ON "Announcement"("pinned", "publishAt");

-- CreateIndex
CREATE INDEX "AnnouncementRole_roleId_idx" ON "AnnouncementRole"("roleId");

-- AddForeignKey
ALTER TABLE "AnnouncementRole" ADD CONSTRAINT "AnnouncementRole_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Garde-fous portés par la base (en plus de la validation applicative).
ALTER TABLE "SiteSettings" ADD CONSTRAINT "SiteSettings_singleton" CHECK ("id" = 'site');
ALTER TABLE "SiteSettings" ADD CONSTRAINT "SiteSettings_color_hex" CHECK ("primaryColor" ~ '^#[0-9a-fA-F]{6}$');
ALTER TABLE "BotHeartbeat" ADD CONSTRAINT "BotHeartbeat_singleton" CHECK ("id" = 'bot');
ALTER TABLE "User" ADD CONSTRAINT "User_bio_length" CHECK ("bio" IS NULL OR char_length("bio") <= 500);
ALTER TABLE "User" ADD CONSTRAINT "User_robPseudo_length" CHECK ("robPseudo" IS NULL OR char_length("robPseudo") BETWEEN 1 AND 32);
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_expiry_after_publish" CHECK ("expiresAt" IS NULL OR "expiresAt" > "publishAt");

-- Ligne de réglages par défaut (valeurs d'origine ; modifiables ensuite depuis le centre d'administration).
INSERT INTO "SiteSettings" ("id", "updatedAt") VALUES ('site', CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;

-- Le rôle d'exécution restreint reçoit les droits DML sur ces tables via les privilèges par défaut (voir docker/postgres-init) ;
-- sans ce rôle (développement), rien à faire. Aucun droit sur le journal d'audit n'est modifié.
