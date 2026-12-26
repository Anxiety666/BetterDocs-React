-- Phase 13.7.3 — DISCORD CONTROL CENTER : réglages, brouillons/modèles, journal d'envoi (identifiants et statut, jamais le contenu des conversations).
CREATE TABLE "DiscordCenterSettings" (
  "id"                TEXT NOT NULL DEFAULT 'center',
  "readEnabled"       BOOLEAN NOT NULL DEFAULT false,
  "sendEnabled"       BOOLEAN NOT NULL DEFAULT false,
  "blockedChannelIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updatedBy"         TEXT,
  "updatedAt"         TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "DiscordCenterSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DiscordCenterSettings_single" CHECK ("id" = 'center'),
  CONSTRAINT "DiscordCenterSettings_blocked" CHECK (cardinality("blockedChannelIds") <= 200)
);

CREATE TABLE "DiscordCenterDraft" (
  "id"        TEXT NOT NULL,
  "kind"      TEXT NOT NULL,
  "name"      TEXT NOT NULL,
  "channelId" TEXT,
  "payload"   JSONB NOT NULL DEFAULT '{}',
  "createdBy" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "DiscordCenterDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DiscordCenterDraft_shape" CHECK ("kind" IN ('DRAFT','TEMPLATE') AND char_length("name") BETWEEN 1 AND 80 AND jsonb_typeof("payload") = 'object')
);
CREATE INDEX "DiscordCenterDraft_kind_updatedAt_idx" ON "DiscordCenterDraft"("kind", "updatedAt");

CREATE TABLE "DiscordCenterMessage" (
  "id"                TEXT NOT NULL,
  "action"            TEXT NOT NULL,
  "status"            TEXT NOT NULL DEFAULT 'PENDING',
  "channelId"         TEXT NOT NULL,
  "messageId"         TEXT,
  "errorCode"         TEXT,
  "actorUserId"       TEXT NOT NULL,
  "idempotencyKey"    TEXT NOT NULL,
  "collectiveMention" BOOLEAN NOT NULL DEFAULT false,
  "attachments"       INTEGER NOT NULL DEFAULT 0,
  "createdAt"         TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "updatedAt"         TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "DiscordCenterMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DiscordCenterMessage_shape" CHECK ("action" IN ('SEND','REPLY','EDIT','DELETE') AND "status" IN ('PENDING','SENT','FAILED'))
);
CREATE UNIQUE INDEX "DiscordCenterMessage_idempotencyKey_key" ON "DiscordCenterMessage"("idempotencyKey");
CREATE INDEX "DiscordCenterMessage_channelId_createdAt_idx" ON "DiscordCenterMessage"("channelId", "createdAt");
CREATE INDEX "DiscordCenterMessage_actorUserId_createdAt_idx" ON "DiscordCenterMessage"("actorUserId", "createdAt");

-- Droits EXPLICITES : le site gère ces tables ; le bot n'a aucun droit. Jamais de DELETE sur le journal d'envoi.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."DiscordCenterSettings", public."DiscordCenterDraft", public."DiscordCenterMessage" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."DiscordCenterSettings" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."DiscordCenterDraft" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."DiscordCenterMessage" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."DiscordCenterSettings", public."DiscordCenterDraft", public."DiscordCenterMessage" FROM robrun_bot;
  END IF;
END $$;
