-- Phase 13.7 — SMART AUTOMATION : personnalisation étendue des automatisations EXISTANTES (aucun second moteur).
-- Table annexe 1-1 avec AutomationConfig (la table d'origine n'est pas modifiée) : nom et description, priorité, nombre maximal d'exécutions,
-- heures silencieuses, conditions du catalogue contrôlé (ET/OU), atelier de message, archivage, compteur d'échecs et arrêt automatique.
CREATE TABLE "AutomationSmart" (
  "key"                 TEXT NOT NULL,
  "displayName"         TEXT,
  "description"         TEXT,
  "priority"            TEXT NOT NULL DEFAULT 'NORMAL',
  "maxRuns"             INTEGER,
  "quietStart"          TEXT,
  "quietEnd"            TEXT,
  "conditionMode"       TEXT NOT NULL DEFAULT 'AND',
  "conditions"          JSONB NOT NULL DEFAULT '[]',
  "workshop"            JSONB NOT NULL DEFAULT '{}',
  "archivedAt"          TIMESTAMPTZ(3),
  "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
  "autoStoppedAt"       TIMESTAMPTZ(3),
  "autoStopReason"      TEXT,
  "updatedBy"           TEXT,
  "updatedAt"           TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "AutomationSmart_pkey" PRIMARY KEY ("key")
);

ALTER TABLE "AutomationSmart" ADD CONSTRAINT "AutomationSmart_shape" CHECK (
  "priority" IN ('LOW','NORMAL','HIGH')
  AND "conditionMode" IN ('AND','OR')
  AND ("displayName" IS NULL OR char_length("displayName") BETWEEN 1 AND 80)
  AND ("description" IS NULL OR char_length("description") <= 300)
  AND ("maxRuns" IS NULL OR "maxRuns" BETWEEN 1 AND 100000)
  AND ("quietStart" IS NULL OR "quietStart" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND ("quietEnd" IS NULL OR "quietEnd" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND ("quietStart" IS NULL) = ("quietEnd" IS NULL)
  AND jsonb_typeof("conditions") = 'array' AND jsonb_array_length("conditions") <= 8
  AND jsonb_typeof("workshop") = 'object'
  AND "consecutiveFailures" >= 0
  AND ("autoStopReason" IS NULL OR char_length("autoStopReason") <= 60)
);

-- Droits EXPLICITES : le site lit/écrit ; le bot lit et met à jour (compteur d'échecs, arrêt automatique) ; jamais de DELETE.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."AutomationSmart" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AutomationSmart" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AutomationSmart" FROM robrun_bot;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AutomationSmart" TO robrun_bot;
  END IF;
END $$;
