-- Phase 6 — publication des annonces sur Discord (facultative, par le bot existant).
-- Migration ADDITIVE : uniquement de NOUVELLES tables et un nouveau type. Aucune table, colonne, donnée ni permission existante
-- n'est modifiée : la version du site/du bot déjà déployée continue de fonctionner à l'identique (elle ignore ces tables).

-- CreateEnum
CREATE TYPE "AnnouncementDiscordStatus" AS ENUM ('PENDING', 'PUBLISHED', 'ERROR', 'DELETED');

-- CreateTable
CREATE TABLE "AnnouncementDiscord" (
    "announcementId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "mentionRoleId" TEXT,
    "status" "AnnouncementDiscordStatus" NOT NULL DEFAULT 'PENDING',
    "messageId" TEXT,
    "desiredVersion" INTEGER NOT NULL,
    "syncedVersion" INTEGER,
    "deleteRequested" BOOLEAN NOT NULL DEFAULT false,
    "nonce" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "requestedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AnnouncementDiscord_pkey" PRIMARY KEY ("announcementId")
);

-- CreateTable
CREATE TABLE "AnnouncementDiscordSettings" (
    "id" TEXT NOT NULL DEFAULT 'announcements',
    "channelId" TEXT,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementDiscordSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AnnouncementDiscordSettings_single" CHECK ("id" = 'announcements')
);

-- CreateIndex
CREATE UNIQUE INDEX "AnnouncementDiscord_nonce_key" ON "AnnouncementDiscord"("nonce");

-- CreateIndex
CREATE INDEX "AnnouncementDiscord_status_nextAttemptAt_idx" ON "AnnouncementDiscord"("status", "nextAttemptAt");

-- AddForeignKey
ALTER TABLE "AnnouncementDiscord" ADD CONSTRAINT "AnnouncementDiscord_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
