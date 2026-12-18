-- CreateEnum
CREATE TYPE "OperationLifecycle" AS ENUM ('DRAFT', 'PLANNED', 'REGISTRATION', 'READY', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "OperationPlan" (
    "eventId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'other',
    "templateKey" TEXT,
    "difficulty" TEXT NOT NULL DEFAULT 'STANDARD',
    "lifecycle" "OperationLifecycle" NOT NULL DEFAULT 'PLANNED',
    "prerequisites" TEXT NOT NULL DEFAULT '',
    "briefing" TEXT NOT NULL DEFAULT '',
    "budgetEstimate" DECIMAL(24,0),
    "minParticipants" INTEGER,
    "leaderDiscordId" TEXT,
    "recurrenceGroupId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationPlan_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "OperationObjective" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "isMain" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OperationObjective_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationChecklistItem" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'TEAM',
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "doneAt" TIMESTAMPTZ(3),
    "doneBy" TEXT,

    CONSTRAINT "OperationChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationChecklistTick" (
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "doneAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationChecklistTick_pkey" PRIMARY KEY ("itemId","userId")
);

-- CreateTable
CREATE TABLE "OperationLoadoutItem" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "perMember" BOOLEAN NOT NULL DEFAULT true,
    "squadId" TEXT,
    "alternative" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OperationLoadoutItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationRosterEntry" (
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "slot" TEXT NOT NULL DEFAULT 'PRIMARY',
    "squadId" TEXT,
    "addedBy" TEXT NOT NULL,
    "addedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationRosterEntry_pkey" PRIMARY KEY ("eventId","userId")
);

-- CreateTable
CREATE TABLE "OperationSquad" (
    "eventId" TEXT NOT NULL,
    "squadId" TEXT NOT NULL,

    CONSTRAINT "OperationSquad_pkey" PRIMARY KEY ("eventId","squadId")
);

-- CreateTable
CREATE TABLE "OperationDebrief" (
    "eventId" TEXT NOT NULL,
    "difficulties" TEXT NOT NULL DEFAULT '',
    "lessons" TEXT NOT NULL DEFAULT '',
    "suggestions" TEXT NOT NULL DEFAULT '',
    "financialNote" TEXT NOT NULL DEFAULT '',
    "writtenBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationDebrief_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "MemberPreference" (
    "userId" TEXT NOT NULL,
    "activityKinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "specialties" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "listed" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "MemberAvailability" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "weekday" INTEGER,
    "startMinute" INTEGER,
    "endMinute" INTEGER,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberGear" (
    "userId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberGear_pkey" PRIMARY KEY ("userId","assetId")
);

-- CreateTable
CREATE TABLE "Squad" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'TEMPORARY',
    "leaderUserId" TEXT,
    "objective" TEXT NOT NULL DEFAULT '',
    "specialties" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMPTZ(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Squad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SquadMember" (
    "squadId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "function" TEXT NOT NULL DEFAULT '',
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SquadMember_pkey" PRIMARY KEY ("squadId","userId")
);

-- CreateTable
CREATE TABLE "Mission" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'TODO',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "dueAt" TIMESTAMPTZ(3),
    "eventId" TEXT,
    "squadId" TEXT,
    "assigneeUserId" TEXT,
    "blockedReason" TEXT NOT NULL DEFAULT '',
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "position" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Mission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionComment" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MissionComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionHistory" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MissionHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommandSettings" (
    "id" TEXT NOT NULL DEFAULT 'command',
    "defaultCapacity" INTEGER,
    "maxOpenSignups" INTEGER NOT NULL DEFAULT 8,
    "recurrenceMaxCount" INTEGER NOT NULL DEFAULT 12,
    "squadMaxMembers" INTEGER NOT NULL DEFAULT 12,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommandSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OperationPlan_kind_idx" ON "OperationPlan"("kind");

-- CreateIndex
CREATE INDEX "OperationPlan_lifecycle_idx" ON "OperationPlan"("lifecycle");

-- CreateIndex
CREATE INDEX "OperationPlan_recurrenceGroupId_idx" ON "OperationPlan"("recurrenceGroupId");

-- CreateIndex
CREATE INDEX "OperationObjective_eventId_position_idx" ON "OperationObjective"("eventId", "position");

-- CreateIndex
CREATE INDEX "OperationChecklistItem_eventId_position_idx" ON "OperationChecklistItem"("eventId", "position");

-- CreateIndex
CREATE INDEX "OperationChecklistTick_userId_idx" ON "OperationChecklistTick"("userId");

-- CreateIndex
CREATE INDEX "OperationLoadoutItem_eventId_position_idx" ON "OperationLoadoutItem"("eventId", "position");

-- CreateIndex
CREATE INDEX "OperationLoadoutItem_assetId_idx" ON "OperationLoadoutItem"("assetId");

-- CreateIndex
CREATE INDEX "OperationRosterEntry_userId_idx" ON "OperationRosterEntry"("userId");

-- CreateIndex
CREATE INDEX "OperationSquad_squadId_idx" ON "OperationSquad"("squadId");

-- CreateIndex
CREATE INDEX "MemberAvailability_userId_kind_idx" ON "MemberAvailability"("userId", "kind");

-- CreateIndex
CREATE INDEX "MemberGear_assetId_idx" ON "MemberGear"("assetId");

-- CreateIndex
CREATE INDEX "Squad_active_idx" ON "Squad"("active");

-- CreateIndex
CREATE INDEX "SquadMember_userId_idx" ON "SquadMember"("userId");

-- CreateIndex
CREATE INDEX "Mission_status_position_idx" ON "Mission"("status", "position");

-- CreateIndex
CREATE INDEX "Mission_assigneeUserId_idx" ON "Mission"("assigneeUserId");

-- CreateIndex
CREATE INDEX "Mission_eventId_idx" ON "Mission"("eventId");

-- CreateIndex
CREATE INDEX "MissionComment_missionId_createdAt_idx" ON "MissionComment"("missionId", "createdAt");

-- CreateIndex
CREATE INDEX "MissionHistory_missionId_at_idx" ON "MissionHistory"("missionId", "at");

-- AddForeignKey
ALTER TABLE "OperationPlan" ADD CONSTRAINT "OperationPlan_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ClanEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationObjective" ADD CONSTRAINT "OperationObjective_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OperationPlan"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationChecklistItem" ADD CONSTRAINT "OperationChecklistItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OperationPlan"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationChecklistTick" ADD CONSTRAINT "OperationChecklistTick_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "OperationChecklistItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationLoadoutItem" ADD CONSTRAINT "OperationLoadoutItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OperationPlan"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationRosterEntry" ADD CONSTRAINT "OperationRosterEntry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OperationPlan"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationSquad" ADD CONSTRAINT "OperationSquad_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OperationPlan"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationSquad" ADD CONSTRAINT "OperationSquad_squadId_fkey" FOREIGN KEY ("squadId") REFERENCES "Squad"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationDebrief" ADD CONSTRAINT "OperationDebrief_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OperationPlan"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPreference" ADD CONSTRAINT "MemberPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAvailability" ADD CONSTRAINT "MemberAvailability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberGear" ADD CONSTRAINT "MemberGear_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SquadMember" ADD CONSTRAINT "SquadMember_squadId_fkey" FOREIGN KEY ("squadId") REFERENCES "Squad"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SquadMember" ADD CONSTRAINT "SquadMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_squadId_fkey" FOREIGN KEY ("squadId") REFERENCES "Squad"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionComment" ADD CONSTRAINT "MissionComment_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionHistory" ADD CONSTRAINT "MissionHistory_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------------------------------------------------
-- Contraintes de forme (additives) : valeurs autorisées et bornes. Aucune donnée existante n'est touchée.
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE "OperationPlan" ADD CONSTRAINT "OperationPlan_difficulty_chk" CHECK ("difficulty" IN ('EASY', 'STANDARD', 'HARD', 'EXTREME'));
ALTER TABLE "OperationPlan" ADD CONSTRAINT "OperationPlan_min_chk" CHECK ("minParticipants" IS NULL OR ("minParticipants" BETWEEN 1 AND 200));
ALTER TABLE "OperationPlan" ADD CONSTRAINT "OperationPlan_budget_chk" CHECK ("budgetEstimate" IS NULL OR ("budgetEstimate" BETWEEN 0 AND 1000000000000000));
ALTER TABLE "OperationChecklistItem" ADD CONSTRAINT "OperationChecklistItem_scope_chk" CHECK ("scope" IN ('TEAM', 'PERSONAL'));
ALTER TABLE "OperationObjective" ADD CONSTRAINT "OperationObjective_status_chk" CHECK ("status" IN ('OPEN', 'DONE', 'MISSED'));
ALTER TABLE "OperationLoadoutItem" ADD CONSTRAINT "OperationLoadoutItem_qty_chk" CHECK ("quantity" BETWEEN 1 AND 999);
ALTER TABLE "OperationRosterEntry" ADD CONSTRAINT "OperationRosterEntry_slot_chk" CHECK ("slot" IN ('PRIMARY', 'SUBSTITUTE'));
ALTER TABLE "MemberAvailability" ADD CONSTRAINT "MemberAvailability_shape_chk" CHECK (
  ("kind" = 'WEEKLY' AND "weekday" BETWEEN 1 AND 7 AND "startMinute" BETWEEN 0 AND 1439 AND "endMinute" BETWEEN 1 AND 1440 AND "endMinute" > "startMinute")
  OR ("kind" IN ('ONEOFF', 'UNAVAILABLE') AND "startsAt" IS NOT NULL AND "endsAt" IS NOT NULL AND "endsAt" > "startsAt")
);
ALTER TABLE "MemberGear" ADD CONSTRAINT "MemberGear_qty_chk" CHECK ("quantity" BETWEEN 1 AND 9999);
ALTER TABLE "Squad" ADD CONSTRAINT "Squad_kind_chk" CHECK ("kind" IN ('PERMANENT', 'TEMPORARY'));
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_status_chk" CHECK ("status" IN ('TODO', 'ASSIGNED', 'IN_PROGRESS', 'BLOCKED', 'DONE'));
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_priority_chk" CHECK ("priority" IN ('LOW', 'NORMAL', 'HIGH', 'URGENT'));

-- L'historique d'une mission est en ajout seul (traçabilité) : UPDATE et DELETE refusés par la base.
CREATE FUNCTION "robrun_mission_history_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN COALESCE(NEW, OLD); END IF; -- suppression en cascade d'une mission
  IF current_user = 'robrun_privacy' THEN
    IF TG_OP = 'UPDATE' AND NEW."id" = OLD."id" AND NEW."missionId" = OLD."missionId" AND NEW."action" = OLD."action"
       AND NEW."details" = OLD."details" AND NEW."at" = OLD."at" THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'L''historique des missions est en ajout seul (UPDATE/DELETE interdits)' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER "MissionHistory_append_only" BEFORE UPDATE OR DELETE ON "MissionHistory" FOR EACH ROW EXECUTE FUNCTION "robrun_mission_history_immutable"();

-- ---------------------------------------------------------------------------------------------------------------------
-- Droits explicites : le site écrit, le bot LIT seulement (les inscriptions passent par les services existants d'événements).
-- ---------------------------------------------------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    FOREACH t IN ARRAY ARRAY['OperationPlan','OperationObjective','OperationChecklistItem','OperationChecklistTick','OperationLoadoutItem','OperationRosterEntry','OperationSquad','OperationDebrief','MemberPreference','MemberAvailability','MemberGear','Squad','SquadMember','Mission','MissionComment','MissionHistory','CommandSettings'] LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM robrun_app', t);
    END LOOP;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."OperationPlan", public."OperationObjective", public."OperationChecklistItem", public."OperationChecklistTick", public."OperationLoadoutItem", public."OperationRosterEntry", public."OperationSquad", public."OperationDebrief", public."MemberPreference", public."MemberAvailability", public."MemberGear", public."Squad", public."SquadMember", public."Mission", public."MissionComment", public."CommandSettings" TO robrun_app;
    GRANT SELECT, INSERT ON TABLE public."MissionHistory" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    FOREACH t IN ARRAY ARRAY['OperationPlan','OperationObjective','OperationChecklistItem','OperationChecklistTick','OperationLoadoutItem','OperationRosterEntry','OperationSquad','OperationDebrief','MemberPreference','MemberAvailability','MemberGear','Squad','SquadMember','Mission','MissionComment','MissionHistory','CommandSettings'] LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM robrun_bot', t);
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO robrun_bot', t);
    END LOOP;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, DELETE ON TABLE public."MemberPreference", public."MemberAvailability", public."MemberGear", public."SquadMember", public."OperationRosterEntry", public."OperationChecklistTick" TO robrun_privacy;
    GRANT SELECT, UPDATE ("assigneeUserId", "createdBy") ON TABLE public."Mission" TO robrun_privacy;
    GRANT SELECT, UPDATE ("leaderUserId", "createdBy") ON TABLE public."Squad" TO robrun_privacy;
    GRANT SELECT, UPDATE ("authorId", "authorName", "body") ON TABLE public."MissionComment" TO robrun_privacy;
    GRANT SELECT, UPDATE ("actorId", "actorName") ON TABLE public."MissionHistory" TO robrun_privacy;
    GRANT SELECT, UPDATE ("leaderDiscordId", "updatedBy") ON TABLE public."OperationPlan" TO robrun_privacy;
    GRANT SELECT, UPDATE ("writtenBy") ON TABLE public."OperationDebrief" TO robrun_privacy;
    GRANT SELECT, UPDATE ("addedBy") ON TABLE public."OperationRosterEntry" TO robrun_privacy;
    GRANT SELECT, UPDATE ("doneBy") ON TABLE public."OperationChecklistItem" TO robrun_privacy;
  END IF;
END $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- RGPD : l'effacement supprime les données PERSONNELLES du centre de commandement (disponibilités, inventaire, préférences,
-- appartenances, cases cochées) et pseudonymise les auteurs (même pseudonyme que partout : traçabilité conservée, identité perdue).
-- ---------------------------------------------------------------------------------------------------------------------
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p134";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_pseudo text;
  v_uid text;
  v_n bigint;
  v_total bigint := 0;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  SELECT "id" INTO v_uid FROM public."User" WHERE "discordId" = p_subject;
  v_res := public.robrun_privacy_anonymize_p134(p_subject, p_scrub);
  v_pseudo := v_res->>'pseudonym';
  IF v_pseudo IS NOT NULL THEN
    IF v_uid IS NOT NULL THEN
      DELETE FROM public."MemberPreference" WHERE "userId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      DELETE FROM public."MemberAvailability" WHERE "userId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      DELETE FROM public."MemberGear" WHERE "userId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      DELETE FROM public."SquadMember" WHERE "userId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      DELETE FROM public."OperationRosterEntry" WHERE "userId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      DELETE FROM public."OperationChecklistTick" WHERE "userId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      UPDATE public."Mission" SET "assigneeUserId" = NULL WHERE "assigneeUserId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      UPDATE public."Squad" SET "leaderUserId" = NULL WHERE "leaderUserId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    END IF;
    UPDATE public."Mission" SET "createdBy" = v_pseudo WHERE "createdBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."Squad" SET "createdBy" = v_pseudo WHERE "createdBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."MissionComment" SET "authorId" = v_pseudo, "authorName" = 'Membre supprimé', "body" = CASE WHEN p_scrub THEN '[supprimé]' ELSE "body" END WHERE "authorId" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."MissionHistory" SET "actorId" = v_pseudo, "actorName" = 'Membre supprimé' WHERE "actorId" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."OperationPlan" SET "leaderDiscordId" = CASE WHEN "leaderDiscordId" = p_subject THEN v_pseudo ELSE "leaderDiscordId" END, "updatedBy" = CASE WHEN "updatedBy" = p_subject THEN v_pseudo ELSE "updatedBy" END WHERE "leaderDiscordId" = p_subject OR "updatedBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."OperationDebrief" SET "writtenBy" = v_pseudo WHERE "writtenBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."OperationRosterEntry" SET "addedBy" = v_pseudo WHERE "addedBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."OperationChecklistItem" SET "doneBy" = v_pseudo WHERE "doneBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('CommandCenter', v_total));
  END IF;
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p134"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p134"(text, boolean) FROM PUBLIC;
