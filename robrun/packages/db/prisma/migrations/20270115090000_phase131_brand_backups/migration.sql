-- Phase 13.1 — préparation du changement d'identité (marque centralisée) et historique des sauvegardes.
-- Migration ADDITIVE : aucune donnée existante n'est modifiée ; les valeurs par défaut reproduisent exactement le comportement actuel.

ALTER TABLE "SiteSettings"
  ADD COLUMN "platformName"   TEXT NOT NULL DEFAULT 'EL ZOBIUM',
  ADD COLUMN "botName"        TEXT NOT NULL DEFAULT 'El Zobbot',
  ADD COLUMN "assistantName"  TEXT NOT NULL DEFAULT 'ZOBIUM INTELLIGENCE',
  ADD COLUMN "tagline"        TEXT NOT NULL DEFAULT '',
  ADD COLUMN "footerText"     TEXT NOT NULL DEFAULT 'EL ZOBIUM · argent virtuel du jeu',
  ADD COLUMN "secondaryColor" TEXT NOT NULL DEFAULT '#ef7d3c',
  ADD COLUMN "mascotName"     TEXT NOT NULL DEFAULT '',
  ADD COLUMN "communityUrl"   TEXT NOT NULL DEFAULT '',
  ADD COLUMN "helpUrl"        TEXT NOT NULL DEFAULT '';

CREATE TABLE "BackupRecord" (
  "id"              TEXT NOT NULL,
  "kind"            TEXT NOT NULL,
  "status"          TEXT NOT NULL,
  "startedAt"       TIMESTAMPTZ(3) NOT NULL,
  "finishedAt"      TIMESTAMPTZ(3),
  "sizeBytes"       BIGINT,
  "sha256"          TEXT,
  "encrypted"       BOOLEAN NOT NULL DEFAULT false,
  "fileName"        TEXT,
  "pgVersion"       TEXT,
  "migrationsCount" INTEGER,
  "tableCounts"     JSONB,
  "verifiedAt"      TIMESTAMPTZ(3),
  "verifyOk"        BOOLEAN,
  "error"           TEXT,
  "createdBy"       TEXT,
  CONSTRAINT "BackupRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BackupRecord_kind_check" CHECK ("kind" IN ('MANUAL', 'SCHEDULED', 'PRE_MIGRATION', 'DRILL')),
  CONSTRAINT "BackupRecord_status_check" CHECK ("status" IN ('OK', 'FAILED'))
);
CREATE INDEX "BackupRecord_startedAt_idx" ON "BackupRecord" ("startedAt");

-- Droits EXPLICITES : le site lit et enregistre l'historique ; le bot n'y a aucun accès ; jamais de DELETE (l'historique se purge seulement par
-- la politique de conservation, exécutée par l'outil de sauvegarde sous le rôle propriétaire).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."BackupRecord" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."BackupRecord" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."BackupRecord" FROM robrun_bot;
  END IF;
END
$$;
