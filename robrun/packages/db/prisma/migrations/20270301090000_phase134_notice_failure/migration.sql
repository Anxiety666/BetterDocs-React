-- Phase 13.4 : état d'échec définitif des notifications de progression (additif ; aucune donnée existante modifiée).
-- `failureReason` est un CODE court (jamais de message Discord brut ni de secret) ; `retries` borne les reprises manuelles.
ALTER TABLE "ProgressionNotice" ADD COLUMN "failureReason" TEXT;
ALTER TABLE "ProgressionNotice" ADD COLUMN "failedAt" TIMESTAMPTZ(3);
ALTER TABLE "ProgressionNotice" ADD COLUMN "retries" INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    GRANT UPDATE ("failureReason","failedAt") ON TABLE public."ProgressionNotice" TO robrun_bot;
  END IF;
END $$;
