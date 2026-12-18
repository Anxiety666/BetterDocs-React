-- Phase 13.3 : EL ZOBIUM PROGRESSION (migration additive : nouvelles tables seulement, aucune donnée existante modifiée).
-- CreateTable
CREATE TABLE "ProgressionSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "rankingsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "seasonsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "minAttendeesForXp" INTEGER NOT NULL DEFAULT 3,
    "notifyChannelId" TEXT,
    "notifyLevelUps" BOOLEAN NOT NULL DEFAULT false,
    "notifyTrophies" BOOLEAN NOT NULL DEFAULT false,
    "notifyGoals" BOOLEAN NOT NULL DEFAULT false,
    "notifyMinLevel" INTEGER NOT NULL DEFAULT 5,
    "notifyMinRarity" TEXT NOT NULL DEFAULT 'EPIC',
    "disabledFeatures" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lastGlobalSyncAt" TIMESTAMPTZ(3),
    "countingFrom" TIMESTAMPTZ(3),
    "historyLog" JSONB NOT NULL DEFAULT '[]',
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressionSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "XpRuleOverride" (
    "key" TEXT NOT NULL,
    "points" INTEGER,
    "weeklyCap" INTEGER,
    "enabled" BOOLEAN,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XpRuleOverride_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Season" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "gameSessionId" TEXT,
    "closedAt" TIMESTAMPTZ(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Season_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeasonResult" (
    "seasonId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "xp" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "level" INTEGER NOT NULL,

    CONSTRAINT "SeasonResult_pkey" PRIMARY KEY ("seasonId","userId")
);

-- CreateTable
CREATE TABLE "ProgressionProfile" (
    "userId" TEXT NOT NULL,
    "xpTotal" INTEGER NOT NULL DEFAULT 0,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "equippedTitle" TEXT,
    "showcase" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lastSeenLevel" INTEGER NOT NULL DEFAULT 1,
    "lastSyncAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressionProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "XpEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ruleKey" TEXT NOT NULL,
    "sourceRef" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'AWARD',
    "reversesId" TEXT,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "seasonId" TEXT,
    "batchId" TEXT,
    "actorDiscordId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XpEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrophyAward" (
    "userId" TEXT NOT NULL,
    "trophyKey" TEXT NOT NULL,
    "tier" INTEGER NOT NULL DEFAULT 1,
    "awardedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'AUTO',
    "seasonId" TEXT,
    "revokedAt" TIMESTAMPTZ(3),
    "revokeReason" TEXT,

    CONSTRAINT "TrophyAward_pkey" PRIMARY KEY ("userId","trophyKey","tier")
);

-- CreateTable
CREATE TABLE "Challenge" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "period" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "rewardXp" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChallengeCompletion" (
    "challengeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "completedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChallengeCompletion_pkey" PRIMARY KEY ("challengeId","userId","periodKey")
);

-- CreateTable
CREATE TABLE "CollectiveGoal" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "metric" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "stages" JSONB NOT NULL DEFAULT '[]',
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3),
    "rewardXp" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "seasonId" TEXT,
    "completedAt" TIMESTAMPTZ(3),
    "finalValue" INTEGER,
    "createdBy" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectiveGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgressionNotice" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "userId" TEXT,
    "ref" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "messageId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "ProgressionNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Season_number_key" ON "Season"("number");

-- CreateIndex
CREATE INDEX "Season_status_idx" ON "Season"("status");

-- CreateIndex
CREATE INDEX "SeasonResult_userId_idx" ON "SeasonResult"("userId");

-- CreateIndex
CREATE INDEX "ProgressionProfile_xpTotal_idx" ON "ProgressionProfile"("xpTotal");

-- CreateIndex
CREATE UNIQUE INDEX "XpEvent_reversesId_key" ON "XpEvent"("reversesId");

-- CreateIndex
CREATE INDEX "XpEvent_userId_occurredAt_idx" ON "XpEvent"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "XpEvent_userId_ruleKey_sourceRef_idx" ON "XpEvent"("userId", "ruleKey", "sourceRef");

-- CreateIndex
CREATE INDEX "XpEvent_seasonId_userId_idx" ON "XpEvent"("seasonId", "userId");

-- CreateIndex
CREATE INDEX "XpEvent_batchId_idx" ON "XpEvent"("batchId");

-- CreateIndex
CREATE INDEX "XpEvent_occurredAt_idx" ON "XpEvent"("occurredAt");

-- CreateIndex
CREATE INDEX "TrophyAward_trophyKey_idx" ON "TrophyAward"("trophyKey");

-- CreateIndex
CREATE INDEX "TrophyAward_userId_awardedAt_idx" ON "TrophyAward"("userId", "awardedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Challenge_key_key" ON "Challenge"("key");

-- CreateIndex
CREATE INDEX "Challenge_active_period_idx" ON "Challenge"("active", "period");

-- CreateIndex
CREATE INDEX "ChallengeCompletion_userId_idx" ON "ChallengeCompletion"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CollectiveGoal_key_key" ON "CollectiveGoal"("key");

-- CreateIndex
CREATE INDEX "CollectiveGoal_active_startsAt_idx" ON "CollectiveGoal"("active", "startsAt");

-- CreateIndex
CREATE INDEX "ProgressionNotice_status_createdAt_idx" ON "ProgressionNotice"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProgressionNotice_kind_userId_ref_key" ON "ProgressionNotice"("kind", "userId", "ref");

-- AddForeignKey
ALTER TABLE "SeasonResult" ADD CONSTRAINT "SeasonResult_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeCompletion" ADD CONSTRAINT "ChallengeCompletion_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "Challenge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------------------------------------------------
-- Phase 13.3 : garde-fous, droits et RGPD (additif ; aucune donnée existante modifiée).

-- Une attribution automatique (AWARD) est unique par membre, règle et source : aucun double crédit possible, même en concurrence.
CREATE UNIQUE INDEX "XpEvent_award_once" ON "XpEvent" ("userId", "ruleKey", "sourceRef") WHERE "kind" = 'AWARD';
ALTER TABLE "XpEvent" ADD CONSTRAINT "XpEvent_shape" CHECK (
  "kind" IN ('AWARD','REVERSAL','MANUAL')
  AND "points" <> 0 AND "points" BETWEEN -100000 AND 100000
  AND ("kind" <> 'AWARD' OR "points" > 0)
  AND ("kind" <> 'REVERSAL' OR ("points" < 0 AND "reversesId" IS NOT NULL))
  AND ("kind" <> 'MANUAL' OR ("reason" IS NOT NULL AND length("reason") BETWEEN 5 AND 300 AND "actorDiscordId" IS NOT NULL))
);
ALTER TABLE "XpEvent" ADD CONSTRAINT "XpEvent_reverses_fk" FOREIGN KEY ("reversesId") REFERENCES "XpEvent"("id") ON DELETE RESTRICT;
ALTER TABLE "ProgressionProfile" ADD CONSTRAINT "ProgressionProfile_shape" CHECK (
  "xpTotal" >= 0 AND "visibility" IN ('PRIVATE','CLAN') AND cardinality("showcase") <= 6
);
ALTER TABLE "ProgressionSettings" ADD CONSTRAINT "ProgressionSettings_single" CHECK ("id" = 1 AND "minAttendeesForXp" BETWEEN 1 AND 50);
ALTER TABLE "Season" ADD CONSTRAINT "Season_shape" CHECK ("status" IN ('PLANNED','ACTIVE','CLOSED') AND ("endsAt" IS NULL OR "endsAt" > "startsAt"));
-- Une seule saison active à la fois.
CREATE UNIQUE INDEX "Season_one_active" ON "Season" ((1)) WHERE "status" = 'ACTIVE';
ALTER TABLE "Challenge" ADD CONSTRAINT "Challenge_shape" CHECK (
  "period" IN ('DAILY','WEEKLY','MONTHLY','PERMANENT','EVENT') AND "target" BETWEEN 1 AND 100000 AND "rewardXp" BETWEEN 0 AND 2000
);
ALTER TABLE "CollectiveGoal" ADD CONSTRAINT "CollectiveGoal_shape" CHECK ("target" BETWEEN 1 AND 100000000 AND "rewardXp" BETWEEN 0 AND 2000);
ALTER TABLE "TrophyAward" ADD CONSTRAINT "TrophyAward_tier" CHECK ("tier" BETWEEN 1 AND 10 AND "source" IN ('AUTO','MANUAL'));

-- Le registre d'expérience est en ajout seul ; seul le rôle d'effacement RGPD peut supprimer les lignes d'un membre effacé.
CREATE FUNCTION "robrun_xp_event_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'robrun_privacy' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Le registre d''expérience est en ajout seul (% interdit)', TG_OP USING ERRCODE = '23000';
END $$;
CREATE TRIGGER "XpEvent_append_only" BEFORE UPDATE OR DELETE ON "XpEvent" FOR EACH ROW EXECUTE FUNCTION "robrun_xp_event_guard"();

-- Un trophée n'est jamais supprimé (il peut être retiré : revokedAt) ; l'effacement RGPD fait exception.
CREATE FUNCTION "robrun_trophy_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'robrun_privacy' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Un trophée ne se supprime pas (le retirer le marque seulement)' USING ERRCODE = '23000';
END $$;
CREATE TRIGGER "TrophyAward_no_delete" BEFORE DELETE ON "TrophyAward" FOR EACH ROW EXECUTE FUNCTION "robrun_trophy_guard"();

-- Droits EXPLICITES par rôle : le site écrit ; le bot lit seulement (et marque l'envoi des annonces facultatives).
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    FOREACH t IN ARRAY ARRAY['ProgressionSettings','XpRuleOverride','Season','SeasonResult','ProgressionProfile','XpEvent','TrophyAward','Challenge','ChallengeCompletion','CollectiveGoal','ProgressionNotice'] LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM robrun_app', t);
    END LOOP;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ProgressionSettings", public."Season", public."ProgressionProfile", public."TrophyAward", public."Challenge", public."CollectiveGoal", public."ProgressionNotice" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."XpRuleOverride" TO robrun_app;
    GRANT SELECT, INSERT ON TABLE public."SeasonResult", public."XpEvent", public."ChallengeCompletion" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    FOREACH t IN ARRAY ARRAY['ProgressionSettings','XpRuleOverride','Season','SeasonResult','ProgressionProfile','XpEvent','TrophyAward','Challenge','ChallengeCompletion','CollectiveGoal','ProgressionNotice'] LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM robrun_bot', t);
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO robrun_bot', t);
    END LOOP;
    GRANT UPDATE ("status","attempts","messageId","sentAt") ON TABLE public."ProgressionNotice" TO robrun_bot;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, DELETE ON TABLE public."ProgressionProfile", public."XpEvent", public."TrophyAward", public."ChallengeCompletion", public."ProgressionNotice", public."SeasonResult" TO robrun_privacy;
  END IF;
END $$;

-- RGPD : l'effacement d'un membre supprime sa progression (profil, registre, trophées, défis, annonces, classements de saison).
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p133";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_uid text;
  v_n bigint;
  v_total bigint := 0;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  SELECT "id" INTO v_uid FROM public."User" WHERE "discordId" = p_subject;
  v_res := public.robrun_privacy_anonymize_p133(p_subject, p_scrub);
  IF v_uid IS NOT NULL THEN
    -- Les écritures d'annulation référencent l'écriture d'origine : on les supprime d'abord.
    DELETE FROM public."XpEvent" WHERE "userId" = v_uid AND "reversesId" IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."XpEvent" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."TrophyAward" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."ChallengeCompletion" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."ProgressionNotice" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."SeasonResult" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."ProgressionProfile" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('Progression*', v_total));
  END IF;
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p133"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p133"(text, boolean) FROM PUBLIC;
