-- Phase 13.7.4 — DISCORD CONTROL CENTER PREMIUM, lot 1 : temps réel (notifications d'événements) et préférences par administrateur.
-- Le bot n'écrit QUE des identifiants (type, salon, message) : jamais de contenu, d'auteur ni de pièce jointe. Rétention courte (purge par le bot).
CREATE TABLE "DiscordCenterEvent" (
  "id"        BIGSERIAL NOT NULL,
  "kind"      TEXT NOT NULL,
  "channelId" TEXT,
  "messageId" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "DiscordCenterEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DiscordCenterEvent_kind" CHECK ("kind" IN ('CREATE','UPDATE','DELETE','BULK_DELETE','REACTION','MENTION','PING','RESYNC')),
  CONSTRAINT "DiscordCenterEvent_ids" CHECK (
    ("channelId" IS NULL OR "channelId" ~ '^[0-9]{17,20}$') AND ("messageId" IS NULL OR "messageId" ~ '^[0-9]{17,20}$')
  )
);
CREATE INDEX "DiscordCenterEvent_createdAt_idx" ON "DiscordCenterEvent"("createdAt");
CREATE INDEX "DiscordCenterEvent_kind_createdAt_idx" ON "DiscordCenterEvent"("kind", "createdAt");

-- Favoris et position de lecture de CHAQUE administrateur (identifiants de salons et de messages seulement).
CREATE TABLE "DiscordCenterPref" (
  "userId"    TEXT NOT NULL,
  "favorites" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "lastRead"  JSONB NOT NULL DEFAULT '{}',
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "DiscordCenterPref_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "DiscordCenterPref_shape" CHECK (cardinality("favorites") <= 50 AND jsonb_typeof("lastRead") = 'object'),
  CONSTRAINT "DiscordCenterPref_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."DiscordCenterEvent", public."DiscordCenterPref" FROM robrun_app;
    GRANT SELECT ON TABLE public."DiscordCenterEvent" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."DiscordCenterPref" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."DiscordCenterEvent", public."DiscordCenterPref" FROM robrun_bot;
    GRANT SELECT ("id"), INSERT, DELETE ON TABLE public."DiscordCenterEvent" TO robrun_bot;
    GRANT USAGE ON SEQUENCE public."DiscordCenterEvent_id_seq" TO robrun_bot;
    -- Le bot ne lit que deux colonnes des réglages : activation de la lecture et salons exclus.
    GRANT SELECT ("readEnabled", "blockedChannelIds") ON TABLE public."DiscordCenterSettings" TO robrun_bot;
  END IF;
END $$;
