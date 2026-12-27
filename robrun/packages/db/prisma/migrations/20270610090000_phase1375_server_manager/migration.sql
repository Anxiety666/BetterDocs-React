-- PHASE 13.7.5 — EL ZOBIUM DISCORD SERVER MANAGER (migration additive : aucune table existante modifiée).
-- Aucune permission du catalogue n'est accordée ici ; aucune conversation n'est stockée (identifiants, réglages et compteurs seulement).
-- CreateTable
CREATE TABLE "ManagerSettings" (
    "id" TEXT NOT NULL DEFAULT 'manager',
    "writeEnabled" BOOLEAN NOT NULL DEFAULT false,
    "protectedRoleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "protectedChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "statsRetentionDays" INTEGER NOT NULL DEFAULT 90,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManagerSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagerAction" (
    "id" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "errorCode" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManagerAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StructureBackup" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StructureBackup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WelcomeConfig" (
    "id" TEXT NOT NULL DEFAULT 'welcome',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "welcomeChannelId" TEXT,
    "welcomeMessage" JSONB NOT NULL DEFAULT '{}',
    "leaveEnabled" BOOLEAN NOT NULL DEFAULT false,
    "leaveChannelId" TEXT,
    "leaveMessage" JSONB NOT NULL DEFAULT '{}',
    "rulesChannelId" TEXT,
    "rulesText" TEXT NOT NULL DEFAULT '',
    "rulesRoleId" TEXT,
    "rulesMessageId" TEXT,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "selfRoleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WelcomeConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingProgress" (
    "discordId" TEXT NOT NULL,
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stepsDone" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rulesAcceptedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingProgress_pkey" PRIMARY KEY ("discordId")
);

-- CreateTable
CREATE TABLE "TicketCategory" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'CUSTOM',
    "handlerRoleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "parentChannelId" TEXT,
    "questions" JSONB NOT NULL DEFAULT '[]',
    "firstResponseMin" INTEGER NOT NULL DEFAULT 240,
    "resolveMin" INTEGER NOT NULL DEFAULT 2880,
    "confidential" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "categoryId" TEXT NOT NULL,
    "openerDiscordId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "assigneeUserId" TEXT,
    "channelId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstResponseAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "closeReason" TEXT,
    "reopenedCount" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketEvent" (
    "id" BIGSERIAL NOT NULL,
    "ticketId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorDiscordId" TEXT,
    "detail" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentConfig" (
    "id" TEXT NOT NULL DEFAULT 'recruitment',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "questions" JSONB NOT NULL DEFAULT '[]',
    "notifyChannelId" TEXT,
    "acceptRoleId" TEXT,
    "acceptedTemplate" TEXT NOT NULL DEFAULT '',
    "refusedTemplate" TEXT NOT NULL DEFAULT '',
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitmentConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "applicantDiscordId" TEXT NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "decidedByUserId" TEXT,
    "decidedAt" TIMESTAMPTZ(3),
    "publicReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationNote" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "authorUserId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TempVoiceConfig" (
    "id" TEXT NOT NULL DEFAULT 'voice',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "triggerChannelId" TEXT,
    "categoryId" TEXT,
    "nameTemplate" TEXT NOT NULL DEFAULT 'Salon de {pseudo}',
    "defaultLimit" INTEGER NOT NULL DEFAULT 0,
    "maxLimit" INTEGER NOT NULL DEFAULT 25,
    "deleteWhenEmpty" BOOLEAN NOT NULL DEFAULT true,
    "emptyDelaySec" INTEGER NOT NULL DEFAULT 30,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TempVoiceConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TempVoiceChannel" (
    "channelId" TEXT NOT NULL,
    "ownerDiscordId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emptySince" TIMESTAMPTZ(3),

    CONSTRAINT "TempVoiceChannel_pkey" PRIMARY KEY ("channelId")
);

-- CreateTable
CREATE TABLE "CommunityStatDaily" (
    "day" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL DEFAULT 'guild',
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CommunityStatDaily_pkey" PRIMARY KEY ("day","metric","scopeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ManagerAction_idempotencyKey_key" ON "ManagerAction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ManagerAction_actorUserId_createdAt_idx" ON "ManagerAction"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "ManagerAction_area_createdAt_idx" ON "ManagerAction"("area", "createdAt");

-- CreateIndex
CREATE INDEX "StructureBackup_createdAt_idx" ON "StructureBackup"("createdAt");

-- CreateIndex
CREATE INDEX "OnboardingProgress_completedAt_idx" ON "OnboardingProgress"("completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TicketCategory_key_key" ON "TicketCategory"("key");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_number_key" ON "Ticket"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_channelId_key" ON "Ticket"("channelId");

-- CreateIndex
CREATE INDEX "Ticket_status_priority_createdAt_idx" ON "Ticket"("status", "priority", "createdAt");

-- CreateIndex
CREATE INDEX "Ticket_categoryId_status_idx" ON "Ticket"("categoryId", "status");

-- CreateIndex
CREATE INDEX "Ticket_openerDiscordId_idx" ON "Ticket"("openerDiscordId");

-- CreateIndex
CREATE INDEX "TicketEvent_ticketId_createdAt_idx" ON "TicketEvent"("ticketId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Application_number_key" ON "Application"("number");

-- CreateIndex
CREATE INDEX "Application_status_createdAt_idx" ON "Application"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Application_applicantDiscordId_idx" ON "Application"("applicantDiscordId");

-- CreateIndex
CREATE INDEX "ApplicationNote_applicationId_createdAt_idx" ON "ApplicationNote"("applicationId", "createdAt");

-- CreateIndex
CREATE INDEX "TempVoiceChannel_ownerDiscordId_idx" ON "TempVoiceChannel"("ownerDiscordId");

-- CreateIndex
CREATE INDEX "CommunityStatDaily_metric_day_idx" ON "CommunityStatDaily"("metric", "day");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "TicketCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketEvent" ADD CONSTRAINT "TicketEvent_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationNote" ADD CONSTRAINT "ApplicationNote_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Historique des tickets : ajout seul (le rôle d'effacement peut seulement retirer l'identité de l'acteur).
CREATE FUNCTION "TicketEvent_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND current_user = 'robrun_privacy' AND NEW."id" = OLD."id" AND NEW."ticketId" = OLD."ticketId"
     AND NEW."kind" = OLD."kind" AND NEW."createdAt" = OLD."createdAt" THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'TicketEvent est en ajout seul : modification ou suppression refusée';
END;
$$;
CREATE TRIGGER "TicketEvent_append_only" BEFORE UPDATE OR DELETE ON "TicketEvent" FOR EACH ROW EXECUTE FUNCTION "TicketEvent_append_only"();

-- Droits PostgreSQL explicites par rôle.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."ManagerSettings", public."ManagerAction", public."StructureBackup", public."WelcomeConfig", public."OnboardingProgress",
      public."TicketCategory", public."Ticket", public."TicketEvent", public."RecruitmentConfig", public."Application", public."ApplicationNote",
      public."TempVoiceConfig", public."TempVoiceChannel", public."CommunityStatDaily" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ManagerSettings", public."ManagerAction", public."WelcomeConfig", public."TicketCategory", public."Ticket",
      public."RecruitmentConfig", public."Application", public."TempVoiceConfig" TO robrun_app;
    GRANT SELECT, INSERT, DELETE ON TABLE public."StructureBackup" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."OnboardingProgress", public."TempVoiceChannel", public."CommunityStatDaily" TO robrun_app;
    GRANT SELECT, INSERT ON TABLE public."TicketEvent", public."ApplicationNote" TO robrun_app;
    GRANT USAGE ON SEQUENCE public."Ticket_number_seq", public."TicketEvent_id_seq", public."Application_number_seq" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."ManagerSettings", public."ManagerAction", public."StructureBackup", public."WelcomeConfig", public."OnboardingProgress",
      public."TicketCategory", public."Ticket", public."TicketEvent", public."RecruitmentConfig", public."Application", public."ApplicationNote",
      public."TempVoiceConfig", public."TempVoiceChannel", public."CommunityStatDaily" FROM robrun_bot;
    GRANT SELECT ON TABLE public."ManagerSettings", public."WelcomeConfig", public."TicketCategory", public."RecruitmentConfig", public."TempVoiceConfig" TO robrun_bot;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."Ticket", public."Application", public."OnboardingProgress" TO robrun_bot;
    GRANT SELECT, INSERT ON TABLE public."TicketEvent" TO robrun_bot;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."TempVoiceChannel" TO robrun_bot;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."CommunityStatDaily" TO robrun_bot;
    GRANT USAGE ON SEQUENCE public."Ticket_number_seq", public."TicketEvent_id_seq", public."Application_number_seq" TO robrun_bot;
  END IF;
END $$;
