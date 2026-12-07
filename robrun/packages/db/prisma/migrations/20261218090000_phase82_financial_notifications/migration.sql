-- Phase 8.2 — notifications financières Discord. Migration ADDITIVE : deux tables, aucune donnée existante modifiée.
-- Les notifications sont DÉSACTIVÉES tant qu'un administrateur ne les a pas configurées (aucun salon n'est codé en dur).

CREATE TABLE "FinancialNotificationSettings" (
  "id" TEXT NOT NULL DEFAULT 'financial',
  "additionsChannelId" TEXT,
  "withdrawalsChannelId" TEXT,
  "additionsEnabled" BOOLEAN NOT NULL DEFAULT false,
  "withdrawalsEnabled" BOOLEAN NOT NULL DEFAULT false,
  "includeReason" BOOLEAN NOT NULL DEFAULT false,
  "updatedBy" TEXT,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialNotificationSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinancialNotificationSettings_single" CHECK ("id" = 'financial'),
  CONSTRAINT "FinancialNotificationSettings_additions_id" CHECK ("additionsChannelId" IS NULL OR "additionsChannelId" ~ '^[0-9]{17,20}$'),
  CONSTRAINT "FinancialNotificationSettings_withdrawals_id" CHECK ("withdrawalsChannelId" IS NULL OR "withdrawalsChannelId" ~ '^[0-9]{17,20}$'),
  -- On ne peut pas activer une publication sans salon choisi.
  CONSTRAINT "FinancialNotificationSettings_additions_channel" CHECK (NOT "additionsEnabled" OR "additionsChannelId" IS NOT NULL),
  CONSTRAINT "FinancialNotificationSettings_withdrawals_channel" CHECK (NOT "withdrawalsEnabled" OR "withdrawalsChannelId" IS NOT NULL)
);

CREATE TABLE "FinancialNotification" (
  "id" TEXT NOT NULL,
  "sourceType" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "eventKey" TEXT NOT NULL,
  "eventKind" TEXT NOT NULL,
  "channelKind" TEXT NOT NULL,
  "sessionId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedUntil" TIMESTAMPTZ(3),
  "messageId" TEXT,
  "nonce" TEXT NOT NULL,
  "sentAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "FinancialNotification_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinancialNotification_sourceType" CHECK ("sourceType" IN ('CONTRIBUTION', 'TREASURY')),
  CONSTRAINT "FinancialNotification_eventKind" CHECK ("eventKind" IN ('CREATED', 'CORRECTED', 'CANCELLED')),
  CONSTRAINT "FinancialNotification_channelKind" CHECK ("channelKind" IN ('ADDITIONS', 'WITHDRAWALS')),
  CONSTRAINT "FinancialNotification_status" CHECK ("status" IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED'))
);
CREATE UNIQUE INDEX "FinancialNotification_eventKey_key" ON "FinancialNotification"("eventKey");
CREATE UNIQUE INDEX "FinancialNotification_nonce_key" ON "FinancialNotification"("nonce");
CREATE INDEX "FinancialNotification_status_nextAttemptAt_idx" ON "FinancialNotification"("status", "nextAttemptAt");
CREATE INDEX "FinancialNotification_sourceType_sourceId_idx" ON "FinancialNotification"("sourceType", "sourceId");

-- La file ne se supprime jamais, et seuls l'état d'envoi peut changer (jamais l'opération visée ni l'identité de l'événement).
CREATE FUNCTION "FinancialNotification_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une notification financière ne se supprime pas' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."sourceType" IS DISTINCT FROM OLD."sourceType" OR NEW."sourceId" IS DISTINCT FROM OLD."sourceId"
     OR NEW."eventKey" IS DISTINCT FROM OLD."eventKey" OR NEW."eventKind" IS DISTINCT FROM OLD."eventKind"
     OR NEW."channelKind" IS DISTINCT FROM OLD."channelKind" OR NEW."nonce" IS DISTINCT FROM OLD."nonce"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'Seul l''état d''envoi d''une notification peut changer' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Un message déjà envoyé ne repasse jamais en attente (pas de doublon par relance).
  IF OLD."status" = 'SENT' AND NEW."status" IS DISTINCT FROM 'SENT' THEN
    RAISE EXCEPTION 'Une notification déjà envoyée ne peut plus être rejouée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "FinancialNotification_guard" BEFORE UPDATE OR DELETE ON "FinancialNotification" FOR EACH ROW EXECUTE FUNCTION "FinancialNotification_guard"();

-- Droits explicites : le site ET le bot (les commandes Discord créent les opérations) ajoutent des lignes et font avancer leur état ;
-- jamais de DELETE. Les réglages ne sont modifiés que par le site.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."FinancialNotification" FROM robrun_app;
    REVOKE ALL ON TABLE public."FinancialNotificationSettings" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."FinancialNotification" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."FinancialNotificationSettings" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."FinancialNotification" FROM robrun_bot;
    REVOKE ALL ON TABLE public."FinancialNotificationSettings" FROM robrun_bot;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."FinancialNotification" TO robrun_bot;
    GRANT SELECT ON TABLE public."FinancialNotificationSettings" TO robrun_bot;
  END IF;
END $$;
