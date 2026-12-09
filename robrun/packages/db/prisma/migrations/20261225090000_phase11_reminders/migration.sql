-- Phase 11 : rappels privés aux membres qui n'ont jamais utilisé le site. Additive : trois tables, aucune table existante modifiée.
ALTER TABLE "User" ADD COLUMN "isBot" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ReminderSettings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "autoEnabled" BOOLEAN NOT NULL DEFAULT false,
  "minIntervalDays" INTEGER NOT NULL DEFAULT 7,
  "maxReminders" INTEGER NOT NULL DEFAULT 3,
  "graceDays" INTEGER NOT NULL DEFAULT 7,
  "customMessage" TEXT,
  "autoEnabledById" TEXT,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ReminderSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReminderSettings_single" CHECK ("id" = 'default'),
  CONSTRAINT "ReminderSettings_bounds" CHECK ("minIntervalDays" BETWEEN 1 AND 90 AND "maxReminders" BETWEEN 1 AND 10 AND "graceDays" BETWEEN 0 AND 365),
  CONSTRAINT "ReminderSettings_message" CHECK ("customMessage" IS NULL OR char_length("customMessage") <= 1200)
);

CREATE TABLE "ReminderDelivery" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "errorCode" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "batchId" TEXT NOT NULL,
  "actorUserId" TEXT,
  "nonce" TEXT NOT NULL,
  "lockedUntil" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMPTZ(3),
  CONSTRAINT "ReminderDelivery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReminderDelivery_kind" CHECK ("kind" IN ('MANUAL', 'AUTO')),
  CONSTRAINT "ReminderDelivery_status" CHECK ("status" IN ('PENDING', 'SENDING', 'SENT', 'FAILED', 'CANCELLED'))
);
CREATE UNIQUE INDEX "ReminderDelivery_nonce_key" ON "ReminderDelivery"("nonce");
CREATE INDEX "ReminderDelivery_userId_createdAt_idx" ON "ReminderDelivery"("userId", "createdAt");
CREATE INDEX "ReminderDelivery_status_createdAt_idx" ON "ReminderDelivery"("status", "createdAt");
-- Jamais deux rappels en attente pour le même membre (anti-doublon garanti par la base).
CREATE UNIQUE INDEX "ReminderDelivery_one_open" ON "ReminderDelivery"("userId") WHERE "status" IN ('PENDING', 'SENDING');

CREATE TABLE "ReminderOptOut" (
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReminderOptOut_pkey" PRIMARY KEY ("userId")
);

-- Droits explicites par rôle PostgreSQL (aucun DELETE : l'historique est conservé ; le bot ne modifie pas les réglages).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."ReminderSettings", public."ReminderDelivery", public."ReminderOptOut" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ReminderSettings" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ReminderDelivery" TO robrun_app;
    GRANT SELECT ON TABLE public."ReminderOptOut" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."ReminderSettings", public."ReminderDelivery", public."ReminderOptOut" FROM robrun_bot;
    GRANT SELECT ON TABLE public."ReminderSettings" TO robrun_bot;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ReminderDelivery" TO robrun_bot;
    GRANT SELECT, INSERT ON TABLE public."ReminderOptOut" TO robrun_bot;
  END IF;
END $$;
