-- CreateEnum
CREATE TYPE "ClanEventStatus" AS ENUM ('OPEN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EventResponse" AS ENUM ('PRESENT', 'ABSENT', 'MAYBE');

-- CreateEnum
CREATE TYPE "EventAttendance" AS ENUM ('ATTENDED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "EventDiscordStatus" AS ENUM ('PENDING', 'PUBLISHED', 'ERROR', 'DELETED');

-- CreateEnum
CREATE TYPE "EventJobStatus" AS ENUM ('PENDING', 'SENT', 'SKIPPED', 'ERROR', 'UNCERTAIN');

-- CreateEnum
CREATE TYPE "EventNoticeKind" AS ENUM ('CHANGED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ClanEvent" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "objective" TEXT NOT NULL DEFAULT '',
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "durationMinutes" INTEGER,
    "capacity" INTEGER,
    "status" "ClanEventStatus" NOT NULL DEFAULT 'OPEN',
    "organizerId" TEXT NOT NULL,
    "organizerName" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "cancelledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClanEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClanEventRole" (
    "eventId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    CONSTRAINT "ClanEventRole_pkey" PRIMARY KEY ("eventId","roleId")
);

-- CreateTable
CREATE TABLE "ClanEventParticipation" (
    "eventId" TEXT NOT NULL,
    "memberDiscordId" TEXT NOT NULL,
    "response" "EventResponse" NOT NULL,
    "attendance" "EventAttendance",
    "respondedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClanEventParticipation_pkey" PRIMARY KEY ("eventId","memberDiscordId")
);

-- CreateTable
CREATE TABLE "ClanEventDiscord" (
    "eventId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "status" "EventDiscordStatus" NOT NULL DEFAULT 'PENDING',
    "messageId" TEXT,
    "desiredVersion" INTEGER NOT NULL DEFAULT 1,
    "syncedVersion" INTEGER,
    "deleteRequested" BOOLEAN NOT NULL DEFAULT false,
    "nonce" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "requestedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClanEventDiscord_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "ClanEventReminder" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "offsetMinutes" INTEGER NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "EventJobStatus" NOT NULL DEFAULT 'PENDING',
    "nonce" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sendStartedAt" TIMESTAMPTZ(3),
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMPTZ(3),
    "sentAt" TIMESTAMPTZ(3),
    "messageId" TEXT,
    "lastError" TEXT,

    CONSTRAINT "ClanEventReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClanEventNotice" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "kind" "EventNoticeKind" NOT NULL,
    "summary" JSONB NOT NULL,
    "status" "EventJobStatus" NOT NULL DEFAULT 'PENDING',
    "nonce" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sendStartedAt" TIMESTAMPTZ(3),
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMPTZ(3),
    "sentAt" TIMESTAMPTZ(3),
    "messageId" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClanEventNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClanEventSettings" (
    "id" TEXT NOT NULL DEFAULT 'events',
    "channelId" TEXT,
    "reminderOffsets" INTEGER[] DEFAULT ARRAY[1440, 60]::INTEGER[],
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClanEventSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClanEvent_startsAt_idx" ON "ClanEvent"("startsAt");

-- CreateIndex
CREATE INDEX "ClanEvent_status_endsAt_idx" ON "ClanEvent"("status", "endsAt");

-- CreateIndex
CREATE INDEX "ClanEventRole_roleId_idx" ON "ClanEventRole"("roleId");

-- CreateIndex
CREATE INDEX "ClanEventParticipation_memberDiscordId_idx" ON "ClanEventParticipation"("memberDiscordId");

-- CreateIndex
CREATE UNIQUE INDEX "ClanEventDiscord_nonce_key" ON "ClanEventDiscord"("nonce");

-- CreateIndex
CREATE INDEX "ClanEventDiscord_status_nextAttemptAt_idx" ON "ClanEventDiscord"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClanEventReminder_nonce_key" ON "ClanEventReminder"("nonce");

-- CreateIndex
CREATE INDEX "ClanEventReminder_status_dueAt_idx" ON "ClanEventReminder"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClanEventReminder_eventId_offsetMinutes_key" ON "ClanEventReminder"("eventId", "offsetMinutes");

-- CreateIndex
CREATE UNIQUE INDEX "ClanEventNotice_nonce_key" ON "ClanEventNotice"("nonce");

-- CreateIndex
CREATE INDEX "ClanEventNotice_status_nextAttemptAt_idx" ON "ClanEventNotice"("status", "nextAttemptAt");

-- AddForeignKey
ALTER TABLE "ClanEventRole" ADD CONSTRAINT "ClanEventRole_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ClanEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClanEventParticipation" ADD CONSTRAINT "ClanEventParticipation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ClanEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClanEventDiscord" ADD CONSTRAINT "ClanEventDiscord_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ClanEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClanEventReminder" ADD CONSTRAINT "ClanEventReminder_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ClanEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClanEventNotice" ADD CONSTRAINT "ClanEventNotice_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ClanEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ================================================================================================================
-- Phase 7 — règles appliquées PAR LA BASE (en plus du service) : bornes, capacité, privilèges explicites, RGPD.
-- ================================================================================================================

-- 1. Bornes de données.
ALTER TABLE "ClanEvent"
  ADD CONSTRAINT "ClanEvent_title_len" CHECK (char_length(btrim("title")) BETWEEN 1 AND 120),
  ADD CONSTRAINT "ClanEvent_description_len" CHECK (char_length("description") <= 4000),
  ADD CONSTRAINT "ClanEvent_objective_len" CHECK (char_length("objective") <= 400),
  ADD CONSTRAINT "ClanEvent_ends_after_start" CHECK ("endsAt" > "startsAt"),
  ADD CONSTRAINT "ClanEvent_capacity_range" CHECK ("capacity" IS NULL OR "capacity" BETWEEN 1 AND 500),
  ADD CONSTRAINT "ClanEvent_duration_range" CHECK ("durationMinutes" IS NULL OR "durationMinutes" BETWEEN 5 AND 1440),
  ADD CONSTRAINT "ClanEvent_organizer_id" CHECK ("organizerId" ~ '^(anon_[0-9a-f]{32}|[0-9]{17,20})$');
ALTER TABLE "ClanEventReminder"
  ADD CONSTRAINT "ClanEventReminder_offset_allowed" CHECK ("offsetMinutes" IN (15, 60, 180, 1440));
ALTER TABLE "ClanEventSettings"
  ADD CONSTRAINT "ClanEventSettings_single_row" CHECK ("id" = 'events'),
  ADD CONSTRAINT "ClanEventSettings_offsets_allowed" CHECK ("reminderOffsets" <@ ARRAY[15, 60, 180, 1440] AND cardinality("reminderOffsets") <= 4);
INSERT INTO "ClanEventSettings" ("id") VALUES ('events');

-- 2. Garde des réponses : QUE le web ou le bot écrive, une réponse n'est possible que sur un événement ouvert, avant son début,
--    et jamais au-delà du nombre de places (verrou par événement : deux « présent » simultanés ne dépassent pas la capacité).
CREATE FUNCTION "ClanEventParticipation_guard"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  ev public."ClanEvent"%ROWTYPE;
  n integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."response" = OLD."response" THEN
    IF NEW."eventId" <> OLD."eventId" OR (NEW."memberDiscordId" <> OLD."memberDiscordId" AND NEW."memberDiscordId" !~ '^anon_[0-9a-f]{32}$') THEN
      RAISE EXCEPTION 'participation immuable' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW; -- marquage de présence, pseudonymisation : pas de contrôle d'ouverture
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('clanevent:' || NEW."eventId", 0));
  SELECT * INTO ev FROM public."ClanEvent" WHERE "id" = NEW."eventId";
  IF NOT FOUND THEN RAISE EXCEPTION 'event_not_found' USING ERRCODE = 'foreign_key_violation'; END IF;
  IF ev."status" <> 'OPEN' OR ev."startsAt" <= now() THEN
    RAISE EXCEPTION 'event_closed' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."response" = 'PRESENT' AND ev."capacity" IS NOT NULL THEN
    SELECT count(*) INTO n FROM public."ClanEventParticipation"
      WHERE "eventId" = NEW."eventId" AND "response" = 'PRESENT' AND "memberDiscordId" <> NEW."memberDiscordId";
    IF n >= ev."capacity" THEN RAISE EXCEPTION 'event_full' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "ClanEventParticipation_guard" BEFORE INSERT OR UPDATE ON "ClanEventParticipation"
  FOR EACH ROW EXECUTE FUNCTION "ClanEventParticipation_guard"();

-- 3. Un événement n'est jamais supprimé par le site (historique) ; le propriétaire de la base peut encore tout faire.
CREATE FUNCTION "ClanEvent_no_delete"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_setting('robrun.allow_event_delete', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Les événements ne se suppriment pas (annulez-les)' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "ClanEvent_no_delete" BEFORE DELETE ON "ClanEvent" FOR EACH ROW EXECUTE FUNCTION "ClanEvent_no_delete"();

-- 4. RGPD : les participations et l'organisateur sont pseudonymisés avec le reste (les comptes de l'historique sont conservés).
GRANT SELECT, UPDATE ON TABLE "ClanEvent", "ClanEventParticipation", "ClanEventDiscord", "ClanEventSettings" TO robrun_privacy;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_core";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_pseudo text;
  v_label text;
  v_uname text := NULL;
  v_names text[] := ARRAY[]::text[];
  v_re text := NULL;
  v_nm text;
  v_u public."User"%ROWTYPE;
  v_n bigint;
  v_events text[];
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_u FROM public."User" WHERE "discordId" = p_subject;
  IF FOUND THEN
    v_uname := v_u."username";
    FOREACH v_nm IN ARRAY ARRAY[v_u."username", v_u."globalName", v_u."robPseudo"] LOOP
      IF v_nm IS NOT NULL AND char_length(btrim(v_nm)) >= 4 THEN
        v_names := v_names || regexp_replace(btrim(v_nm), '([^[:alnum:]_ ])', '\\\1', 'g');
      END IF;
    END LOOP;
    IF p_scrub AND cardinality(v_names) > 0 THEN v_re := array_to_string(v_names, '|'); END IF;
  END IF;

  v_res := public.robrun_privacy_anonymize_core(p_subject, p_scrub);
  v_pseudo := v_res->>'pseudonym';
  v_label := 'Ancien membre #' || substr(v_pseudo, 6, 4);

  SELECT coalesce(array_agg(DISTINCT "eventId"), ARRAY[]::text[]) INTO v_events FROM public."ClanEventParticipation" WHERE "memberDiscordId" = p_subject;
  UPDATE public."ClanEventParticipation" SET "memberDiscordId" = v_pseudo WHERE "memberDiscordId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('ClanEventParticipation', v_n));

  v_events := v_events || coalesce((SELECT array_agg("id") FROM public."ClanEvent" WHERE "organizerId" = p_subject), ARRAY[]::text[]);
  UPDATE public."ClanEvent" SET
    "organizerId" = CASE WHEN "organizerId" = p_subject THEN v_pseudo ELSE "organizerId" END,
    "organizerName" = CASE WHEN "organizerId" = p_subject THEN v_label ELSE "organizerName" END,
    "createdById" = CASE WHEN "createdById" = p_subject THEN v_pseudo ELSE "createdById" END,
    "createdBy" = CASE WHEN "createdById" = p_subject THEN v_label ELSE "createdBy" END,
    "updatedBy" = CASE WHEN "updatedBy" IS NOT NULL AND "updatedBy" = v_uname THEN v_label ELSE "updatedBy" END,
    "title" = CASE WHEN v_re IS NOT NULL THEN public.robrun_privacy_scrub("title", v_re) ELSE "title" END,
    "description" = CASE WHEN v_re IS NOT NULL THEN public.robrun_privacy_scrub("description", v_re) ELSE "description" END,
    "objective" = CASE WHEN v_re IS NOT NULL THEN public.robrun_privacy_scrub("objective", v_re) ELSE "objective" END
  WHERE "organizerId" = p_subject OR "createdById" = p_subject OR ("updatedBy" IS NOT NULL AND "updatedBy" = v_uname)
     OR (v_re IS NOT NULL AND ("title" ~* v_re OR "description" ~* v_re OR "objective" ~* v_re));
  UPDATE public."ClanEventDiscord" SET "requestedBy" = v_pseudo WHERE "requestedBy" = p_subject;
  UPDATE public."ClanEventSettings" SET "updatedBy" = v_label WHERE v_uname IS NOT NULL AND "updatedBy" = v_uname;
  -- Les messages Discord déjà publiés sont réécrits (comptes et organisateur à jour) par le bot.
  UPDATE public."ClanEventDiscord" SET "desiredVersion" = "desiredVersion" + 1, "status" = 'PENDING', "attempts" = 0, "lastError" = NULL,
    "nextAttemptAt" = to_timestamp(0), "lockedUntil" = NULL
  WHERE "eventId" = ANY (v_events) AND "messageId" IS NOT NULL AND "status" <> 'DELETED' AND NOT "deleteRequested";
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;

-- Les actions d'audit des événements sont purgeables comme les autres traces techniques (jamais permissions, finances, RGPD).
CREATE OR REPLACE FUNCTION "robrun_privacy_audit_purgeable"(p_category text, p_action text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS
$$ SELECT p_category = 'SYNC'
       OR (p_category = 'SYSTEM' AND p_action ~ '^(announcement|discord_command|profile|settings|member|reconcile|roles|event)[._]') $$;

-- 5. PRIVILÈGES EXPLICITES (on ne se repose jamais sur les privilèges par défaut). Pas de DELETE ni de TRUNCATE pour les rôles applicatifs
--    (historique). Le rôle du site cumule ce que le bot fait quand il n'a pas de rôle dédié ; le bot dédié reste au strict nécessaire.
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    FOREACH t IN ARRAY ARRAY['ClanEvent', 'ClanEventParticipation', 'ClanEventDiscord', 'ClanEventReminder', 'ClanEventNotice', 'ClanEventSettings'] LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM robrun_app', t);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO robrun_app', t);
    END LOOP;
    REVOKE ALL ON TABLE public."ClanEventRole" FROM robrun_app;
    GRANT SELECT, INSERT, DELETE ON TABLE public."ClanEventRole" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."ClanEvent", public."ClanEventRole", public."ClanEventParticipation", public."ClanEventDiscord",
      public."ClanEventReminder", public."ClanEventNotice", public."ClanEventSettings" FROM robrun_bot;
    GRANT SELECT ON TABLE public."ClanEvent", public."ClanEventRole", public."ClanEventSettings" TO robrun_bot;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ClanEventParticipation" TO robrun_bot;
    GRANT SELECT, UPDATE ON TABLE public."ClanEventDiscord", public."ClanEventReminder", public."ClanEventNotice" TO robrun_bot;
  END IF;
END $$;
