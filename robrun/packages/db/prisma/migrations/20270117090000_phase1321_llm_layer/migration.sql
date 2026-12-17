-- Phase 13.2.1 : couche « modèle de langage » indépendante des fournisseurs (migration additive, aucune donnée existante modifiée).
CREATE TABLE "LlmUsage" (
  "day"        DATE NOT NULL,
  "providerId" TEXT NOT NULL,
  "model"      TEXT NOT NULL,
  "requests"   INTEGER NOT NULL DEFAULT 0,
  "failures"   INTEGER NOT NULL DEFAULT 0,
  "cacheHits"  INTEGER NOT NULL DEFAULT 0,
  "tokensIn"   BIGINT NOT NULL DEFAULT 0,
  "tokensOut"  BIGINT NOT NULL DEFAULT 0,
  "costMicros" BIGINT NOT NULL DEFAULT 0,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LlmUsage_pkey" PRIMARY KEY ("day", "providerId", "model"),
  CONSTRAINT "LlmUsage_nonneg" CHECK ("requests" >= 0 AND "failures" >= 0 AND "cacheHits" >= 0 AND "tokensIn" >= 0 AND "tokensOut" >= 0 AND "costMicros" >= 0)
);
CREATE INDEX "LlmUsage_providerId_day_idx" ON "LlmUsage" ("providerId", "day");

CREATE TABLE "LlmSettings" (
  "id"        TEXT NOT NULL DEFAULT 'default',
  "enabled"   BOOLEAN NOT NULL DEFAULT false,
  "config"    JSONB NOT NULL DEFAULT '{}',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LlmSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LlmSettings_single" CHECK ("id" = 'default')
);

-- Droits EXPLICITES : le site lit et écrit ; le bot n'a AUCUN droit (il n'appelle jamais de modèle de langage).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."LlmUsage" FROM robrun_app;
    REVOKE ALL ON TABLE public."LlmSettings" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."LlmUsage" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."LlmSettings" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."LlmUsage" FROM robrun_bot;
    REVOKE ALL ON TABLE public."LlmSettings" FROM robrun_bot;
  END IF;
END
$$;
