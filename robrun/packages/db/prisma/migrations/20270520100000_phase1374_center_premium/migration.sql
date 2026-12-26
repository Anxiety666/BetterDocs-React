-- Phase 13.7.4 — DISCORD CONTROL CENTER premium : annonces programmées (file = AutomationRun de SMART AUTOMATION), modération.
-- Additive. Aucune permission accordée ici (le catalogue vit dans le code ; rien n'est jamais accordé automatiquement).

-- Le journal d'envoi accepte les nouvelles actions du centre (réactions, épingles, sondages, publications programmées).
ALTER TABLE "DiscordCenterMessage" DROP CONSTRAINT "DiscordCenterMessage_shape";
ALTER TABLE "DiscordCenterMessage" ADD CONSTRAINT "DiscordCenterMessage_shape" CHECK (
  "action" IN ('SEND','REPLY','EDIT','DELETE','REACT','UNREACT','PIN','UNPIN','POLL','SCHEDULED')
  AND "status" IN ('PENDING','SENT','FAILED')
);

-- Annonces programmées : le contenu et la cible vivent ici ; la PLANIFICATION est une ligne `AutomationRun` du moteur SMART existant
-- (même file, mêmes verrous, mêmes reprises, mêmes limites par salon) : aucun second moteur.
CREATE TABLE "DiscordScheduledAnnouncement" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "compose" JSONB NOT NULL,
  "poll" JSONB,
  "scheduledFor" TIMESTAMPTZ(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "collectiveMention" BOOLEAN NOT NULL DEFAULT false,
  "idempotencyKey" TEXT NOT NULL,
  "runId" TEXT,
  "messageId" TEXT,
  "errorCode" TEXT,
  "publishedAt" TIMESTAMPTZ(3),
  "cancelledAt" TIMESTAMPTZ(3),
  "cancelledByUserId" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiscordScheduledAnnouncement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DiscordScheduledAnnouncement_shape" CHECK (
    "status" IN ('SCHEDULED','PUBLISHING','PUBLISHED','CANCELLED','FAILED')
    AND "channelId" ~ '^[0-9]{17,20}$'
    AND char_length("title") BETWEEN 1 AND 80
    AND jsonb_typeof("compose") = 'object'
    AND ("messageId" IS NULL OR "messageId" ~ '^[0-9]{17,20}$')
  )
);
CREATE UNIQUE INDEX "DiscordScheduledAnnouncement_idempotencyKey_key" ON "DiscordScheduledAnnouncement"("idempotencyKey");
CREATE INDEX "DiscordScheduledAnnouncement_status_scheduledFor_idx" ON "DiscordScheduledAnnouncement"("status", "scheduledFor");
CREATE INDEX "DiscordScheduledAnnouncement_channelId_idx" ON "DiscordScheduledAnnouncement"("channelId");

-- Motifs de modération (catalogue géré par `discord.moderation.manage`).
CREATE TABLE "ModerationReason" (
  "id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModerationReason_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ModerationReason_shape" CHECK (char_length("label") BETWEEN 3 AND 80)
);
CREATE UNIQUE INDEX "ModerationReason_label_key" ON "ModerationReason"("label");

-- Historique des sanctions : AJOUT SEUL. Une sanction n'est jamais modifiée ni supprimée ; la lever crée une ligne distincte
-- (UNTIMEOUT / UNBAN). Seuls le statut, le code d'erreur et la date d'application d'une ligne EN ATTENTE peuvent changer.
CREATE TABLE "ModerationCase" (
  "id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "targetDiscordId" TEXT NOT NULL,
  "targetLabel" TEXT NOT NULL,
  "reasonId" TEXT,
  "reason" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "channelId" TEXT,
  "messageId" TEXT,
  "expiresAt" TIMESTAMPTZ(3),
  "errorCode" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "appliedAt" TIMESTAMPTZ(3),
  CONSTRAINT "ModerationCase_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ModerationCase_shape" CHECK (
    "action" IN ('WARN','TIMEOUT','UNTIMEOUT','KICK','BAN','UNBAN','DELETE_MESSAGE')
    AND "status" IN ('PENDING','DONE','FAILED')
    AND "targetDiscordId" ~ '^[0-9]{17,20}$'
    AND char_length("reason") BETWEEN 5 AND 300
    AND char_length("targetLabel") BETWEEN 1 AND 80
    AND ("channelId" IS NULL OR "channelId" ~ '^[0-9]{17,20}$')
    AND ("messageId" IS NULL OR "messageId" ~ '^[0-9]{17,20}$')
  )
);
CREATE UNIQUE INDEX "ModerationCase_idempotencyKey_key" ON "ModerationCase"("idempotencyKey");
CREATE INDEX "ModerationCase_targetDiscordId_createdAt_idx" ON "ModerationCase"("targetDiscordId", "createdAt");
CREATE INDEX "ModerationCase_actorUserId_createdAt_idx" ON "ModerationCase"("actorUserId", "createdAt");

CREATE OR REPLACE FUNCTION "ModerationCase_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ModerationCase est en ajout seul : suppression refusée';
  END IF;
  IF OLD."status" <> 'PENDING' THEN
    RAISE EXCEPTION 'ModerationCase : une sanction terminée ne peut plus être modifiée';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."action" IS DISTINCT FROM OLD."action"
     OR NEW."targetDiscordId" IS DISTINCT FROM OLD."targetDiscordId" OR NEW."targetLabel" IS DISTINCT FROM OLD."targetLabel"
     OR NEW."reasonId" IS DISTINCT FROM OLD."reasonId" OR NEW."reason" IS DISTINCT FROM OLD."reason"
     OR NEW."actorUserId" IS DISTINCT FROM OLD."actorUserId" OR NEW."channelId" IS DISTINCT FROM OLD."channelId"
     OR NEW."messageId" IS DISTINCT FROM OLD."messageId" OR NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt"
     OR NEW."idempotencyKey" IS DISTINCT FROM OLD."idempotencyKey" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'ModerationCase : seuls le statut, le code d''erreur et la date d''application peuvent changer';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ModerationCase_guard_trg" BEFORE UPDATE OR DELETE ON "ModerationCase"
  FOR EACH ROW EXECUTE FUNCTION "ModerationCase_guard"();

-- Signalements INTERNES : Discord n'offre aucune API de signalement de membres aux bots ; un administrateur signale ici un message
-- (identifiants et note seulement, jamais le contenu du message).
CREATE TABLE "ModerationReport" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "targetDiscordId" TEXT,
  "reporterUserId" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "handledByUserId" TEXT,
  "handledAt" TIMESTAMPTZ(3),
  "caseId" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModerationReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ModerationReport_shape" CHECK (
    "status" IN ('OPEN','DISMISSED','ACTIONED')
    AND "channelId" ~ '^[0-9]{17,20}$' AND "messageId" ~ '^[0-9]{17,20}$'
    AND ("targetDiscordId" IS NULL OR "targetDiscordId" ~ '^[0-9]{17,20}$')
    AND char_length("note") BETWEEN 3 AND 500
  )
);
CREATE UNIQUE INDEX "ModerationReport_open_once" ON "ModerationReport"("messageId", "reporterUserId") WHERE "status" = 'OPEN';
CREATE INDEX "ModerationReport_status_createdAt_idx" ON "ModerationReport"("status", "createdAt");

-- Droits PostgreSQL explicites : le site gère tout ; le bot ne fait que publier les annonces programmées (colonnes de résultat seulement)
-- et n'a AUCUN droit sur la modération.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."DiscordScheduledAnnouncement", public."ModerationReason", public."ModerationCase", public."ModerationReport" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."DiscordScheduledAnnouncement" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ModerationReason" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ModerationCase" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ModerationReport" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."DiscordScheduledAnnouncement", public."ModerationReason", public."ModerationCase", public."ModerationReport" FROM robrun_bot;
    GRANT SELECT ON TABLE public."DiscordScheduledAnnouncement" TO robrun_bot;
    GRANT UPDATE ("status", "messageId", "errorCode", "publishedAt", "updatedAt") ON TABLE public."DiscordScheduledAnnouncement" TO robrun_bot;
    GRANT SELECT ("sendEnabled", "readEnabled", "blockedChannelIds") ON TABLE public."DiscordCenterSettings" TO robrun_bot;
  END IF;
END
$$;
