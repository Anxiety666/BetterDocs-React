-- Phase 10 : renseignements sur le jeu (MetaForge, Steam). Additive : aucune table existante n'est modifiée, aucune permission n'est accordée.
-- Aucune donnée de membre dans ces tables (RGPD : rien à anonymiser ; l'auteur d'un choix de serveur n'est écrit que dans l'AuditLog).

CREATE TABLE "IntelCache" (
  "key" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "fetchedAt" TIMESTAMPTZ(3) NOT NULL,
  "attemptAt" TIMESTAMPTZ(3),
  "failures" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "retryAfter" TIMESTAMPTZ(3),
  CONSTRAINT "IntelCache_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "IntelSample" (
  "id" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "takenAt" TIMESTAMPTZ(3) NOT NULL,
  "players" INTEGER NOT NULL,
  CONSTRAINT "IntelSample_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "IntelSample_players_check" CHECK ("players" >= 0 AND "players" <= 100000000)
);
CREATE UNIQUE INDEX "IntelSample_source_takenAt_key" ON "IntelSample"("source", "takenAt");

CREATE TABLE "IntelServer" (
  "region" TEXT NOT NULL,
  "serverId" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "startedAt" TIMESTAMPTZ(3),
  "firstSeenAt" TIMESTAMPTZ(3) NOT NULL,
  "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
  "closedAt" TIMESTAMPTZ(3),
  "peak" INTEGER NOT NULL DEFAULT 0,
  "occupancy" INTEGER NOT NULL DEFAULT 0,
  "wipes" INTEGER NOT NULL DEFAULT 0,
  "scheduled" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "IntelServer_pkey" PRIMARY KEY ("region", "serverId")
);
CREATE INDEX "IntelServer_closedAt_idx" ON "IntelServer"("closedAt");

CREATE TABLE "ClanServer" (
  "id" TEXT NOT NULL DEFAULT 'clan',
  "region" TEXT NOT NULL,
  "serverId" INTEGER NOT NULL,
  "serverName" TEXT NOT NULL,
  "type" TEXT,
  "startedAt" TIMESTAMPTZ(3),
  "sessionId" TEXT NOT NULL,
  "selectedAt" TIMESTAMPTZ(3) NOT NULL,
  "closedDetectedAt" TIMESTAMPTZ(3),
  CONSTRAINT "ClanServer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClanServer_single_row" CHECK ("id" = 'clan')
);
ALTER TABLE "ClanServer" ADD CONSTRAINT "ClanServer_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ------------------------------------------------------------------------------------------------------------------- droits
-- Le site et le bot rafraîchissent le cache et les mesures ; seul le site (administrateur) choisit le serveur du clan ; le bot constate sa fermeture.
-- Aucun DELETE pour le site ; le bot purge ses anciennes mesures et anciens serveurs.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."IntelCache", public."IntelSample", public."IntelServer", public."ClanServer" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."IntelCache" TO robrun_app;
    GRANT SELECT, INSERT ON TABLE public."IntelSample" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."IntelServer" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ClanServer" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."IntelCache", public."IntelSample", public."IntelServer", public."ClanServer" FROM robrun_bot;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."IntelCache" TO robrun_bot;
    GRANT SELECT, INSERT, DELETE ON TABLE public."IntelSample" TO robrun_bot;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."IntelServer" TO robrun_bot;
    GRANT SELECT, UPDATE ON TABLE public."ClanServer" TO robrun_bot;
  END IF;
END $$;
