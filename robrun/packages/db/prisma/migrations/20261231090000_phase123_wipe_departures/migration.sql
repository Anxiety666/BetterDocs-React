-- Départ collectif (« Wipe » du clan) : PLANIFICATION uniquement. Additive : deux tables ; deux contraintes de rappels élargies.
-- Un départ planifié EST une opération du clan (ClanEvent) : inscriptions, rappels, avis de modification et publication Discord réutilisent
-- les mécanismes de la phase 7. La table WipeDeparture ne porte que les détails propres au départ (serveur, région, message, rôle).
-- Planifier un départ ne touche JAMAIS aux finances ni aux sessions : le Wipe financier (phase 8) reste une action distincte.

-- Rappels : « 5 minutes avant » et « à l'heure du départ » (0) s'ajoutent aux délais existants.
ALTER TABLE "ClanEventReminder" DROP CONSTRAINT "ClanEventReminder_offset_allowed";
ALTER TABLE "ClanEventReminder" ADD CONSTRAINT "ClanEventReminder_offset_allowed" CHECK ("offsetMinutes" IN (0, 5, 15, 60, 180, 1440));
ALTER TABLE "ClanEventSettings" DROP CONSTRAINT "ClanEventSettings_offsets_allowed";
ALTER TABLE "ClanEventSettings" ADD CONSTRAINT "ClanEventSettings_offsets_allowed" CHECK ("reminderOffsets" <@ ARRAY[0, 5, 15, 60, 180, 1440] AND cardinality("reminderOffsets") <= 6);

CREATE TABLE "WipeDeparture" (
  "eventId" TEXT NOT NULL,
  "region" TEXT NOT NULL DEFAULT 'EU',
  "serverName" TEXT,
  "message" TEXT NOT NULL DEFAULT '',
  "mentionRoleId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WipeDeparture_pkey" PRIMARY KEY ("eventId"),
  CONSTRAINT "WipeDeparture_event_fkey" FOREIGN KEY ("eventId") REFERENCES "ClanEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "WipeDeparture_region" CHECK ("region" IN ('EU', 'NA')),
  CONSTRAINT "WipeDeparture_status" CHECK ("status" IN ('SCHEDULED', 'CANCELLED', 'DONE')),
  CONSTRAINT "WipeDeparture_server_len" CHECK (char_length(coalesce("serverName", '')) <= 80),
  CONSTRAINT "WipeDeparture_message_len" CHECK (char_length("message") <= 400),
  CONSTRAINT "WipeDeparture_role_snowflake" CHECK ("mentionRoleId" IS NULL OR "mentionRoleId" ~ '^[0-9]{15,25}$')
);
-- Protection contre les doublons : UN SEUL départ planifié à la fois (garanti par la base, pas seulement par l'application).
CREATE UNIQUE INDEX "WipeDeparture_one_scheduled" ON "WipeDeparture" ((1)) WHERE "status" = 'SCHEDULED';

-- Réglages (une seule ligne) : salon de publication (choisi sur le site) et délais de rappel.
CREATE TABLE "WipeSettings" (
  "id" TEXT NOT NULL DEFAULT 'wipe',
  "channelId" TEXT,
  "reminderOffsets" INTEGER[] NOT NULL DEFAULT ARRAY[1440, 180, 60, 15, 5, 0],
  "updatedBy" TEXT,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WipeSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WipeSettings_singleton" CHECK ("id" = 'wipe'),
  CONSTRAINT "WipeSettings_channel" CHECK ("channelId" IS NULL OR "channelId" ~ '^[0-9]{15,25}$'),
  CONSTRAINT "WipeSettings_offsets" CHECK ("reminderOffsets" <@ ARRAY[0, 5, 15, 60, 180, 1440] AND cardinality("reminderOffsets") <= 6)
);
INSERT INTO "WipeSettings" ("id") VALUES ('wipe');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."WipeDeparture", public."WipeSettings" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."WipeDeparture", public."WipeSettings" TO robrun_app;
  END IF;
END $$;
