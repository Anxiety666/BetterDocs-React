-- PHASE 13.7.7 — SMART AUTOPILOT. Migration additive : trois tables annexes (aucun second moteur d'automatisation).
--  - AutopilotSettings : mode choisi, politique d'autonomie, correspondance « emplacement logique → salon », suspension globale.
--  - AutopilotSnapshot : sauvegardes de configuration (avant installation, avant suspension, manuelles) pour la restauration.
--  - AutopilotDecision : journal des décisions et des constats (ajout seul, appliqué par la base).

CREATE TABLE "AutopilotSettings" (
    "id" TEXT NOT NULL DEFAULT 'autopilot',
    "mode" TEXT NOT NULL DEFAULT 'BALANCED',
    "autonomy" TEXT NOT NULL DEFAULT 'PROPOSE',
    "slotChannels" JSONB NOT NULL DEFAULT '{}',
    "suspended" BOOLEAN NOT NULL DEFAULT false,
    "lastAnalysisAt" TIMESTAMPTZ(3),
    "lastAppliedAt" TIMESTAMPTZ(3),
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AutopilotSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AutopilotSettings_singleton" CHECK ("id" = 'autopilot'),
    CONSTRAINT "AutopilotSettings_mode" CHECK ("mode" IN ('ESSENTIAL', 'BALANCED', 'COMPLETE')),
    CONSTRAINT "AutopilotSettings_autonomy" CHECK ("autonomy" IN ('OFF', 'PROPOSE', 'SAFE'))
);
INSERT INTO "AutopilotSettings" ("id") VALUES ('autopilot');

CREATE TABLE "AutopilotSnapshot" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AutopilotSnapshot_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AutopilotSnapshot_kind" CHECK ("kind" IN ('MANUAL', 'PRE_APPLY', 'PRE_SUSPEND', 'PRE_RESTORE'))
);
CREATE INDEX "AutopilotSnapshot_createdAt_idx" ON "AutopilotSnapshot"("createdAt");

CREATE TABLE "AutopilotDecision" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "automationKey" TEXT,
    "slot" TEXT,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "actor" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "dedupeKey" TEXT,
    CONSTRAINT "AutopilotDecision_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AutopilotDecision_createdAt_idx" ON "AutopilotDecision"("createdAt");
CREATE INDEX "AutopilotDecision_dedupeKey_createdAt_idx" ON "AutopilotDecision"("dedupeKey", "createdAt");

CREATE FUNCTION "AutopilotDecision_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AutopilotDecision est un journal en ajout seul' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER "AutopilotDecision_append_only" BEFORE UPDATE OR DELETE ON "AutopilotDecision"
  FOR EACH ROW EXECUTE FUNCTION "AutopilotDecision_append_only"();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."AutopilotSettings", public."AutopilotSnapshot", public."AutopilotDecision" FROM robrun_app;
    GRANT SELECT, UPDATE ON TABLE public."AutopilotSettings" TO robrun_app;
    GRANT SELECT, INSERT, DELETE ON TABLE public."AutopilotSnapshot" TO robrun_app;
    GRANT SELECT, INSERT ON TABLE public."AutopilotDecision" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AutopilotSettings", public."AutopilotSnapshot", public."AutopilotDecision" FROM robrun_bot;
    GRANT SELECT ON TABLE public."AutopilotSettings" TO robrun_bot;
    GRANT SELECT, INSERT ON TABLE public."AutopilotDecision" TO robrun_bot;
  END IF;
END $$;
