-- PHASE 13.7.7 (suite) — SMART AUTOPILOT : surveillance permanente par le bot, niveaux d'autonomie, interrupteur d'urgence.
-- Migration additive (la précédente reste immuable) :
--  * trois niveaux d'autonomie : MONITOR (surveillance), ASSIST (corrections préparées, validation humaine), CONTROLLED (corrections
--    non destructives explicitement autorisées) ; ancien OFF/PROPOSE/SAFE converti ;
--  * interrupteur d'urgence, limites d'exécution (par heure / par jour), types de corrections autorisés ;
--  * AutopilotFinding : constats persistants dédoublonnés, avec la correction PRÉPARÉE (jamais exécutée par la table elle-même) ;
--  * droits du bot STRICTEMENT limités : il lit les réglages, écrit des constats (colonnes limitées) et journalise ; il n'a AUCUN droit
--    d'écriture sur AutomationConfig. Une correction automatique passe par UNE fonction SECURITY DEFINER qui ne sait faire que
--    « désactiver » ou « rattacher au salon mémorisé par l'administrateur », sous niveau CONTROLLED, interrupteur ouvert et plafonds.

ALTER TABLE "AutopilotSettings" DROP CONSTRAINT "AutopilotSettings_autonomy";
UPDATE "AutopilotSettings" SET "autonomy" = CASE "autonomy" WHEN 'OFF' THEN 'MONITOR' WHEN 'PROPOSE' THEN 'ASSIST' WHEN 'SAFE' THEN 'CONTROLLED' ELSE "autonomy" END;
ALTER TABLE "AutopilotSettings" ALTER COLUMN "autonomy" SET DEFAULT 'ASSIST';
ALTER TABLE "AutopilotSettings" ADD CONSTRAINT "AutopilotSettings_autonomy" CHECK ("autonomy" IN ('MONITOR', 'ASSIST', 'CONTROLLED'));

ALTER TABLE "AutopilotSettings"
  ADD COLUMN "emergencyStop" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "watchEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "watchIntervalMin" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN "maxAutoPerHour" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "maxAutoPerDay" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN "autoKinds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "lastWatchAt" TIMESTAMPTZ(3),
  ADD COLUMN "emergencyBy" TEXT,
  ADD COLUMN "emergencyAt" TIMESTAMPTZ(3);
ALTER TABLE "AutopilotSettings"
  ADD CONSTRAINT "AutopilotSettings_interval" CHECK ("watchIntervalMin" BETWEEN 5 AND 240),
  ADD CONSTRAINT "AutopilotSettings_limits" CHECK ("maxAutoPerHour" BETWEEN 0 AND 20 AND "maxAutoPerDay" BETWEEN 0 AND 100),
  ADD CONSTRAINT "AutopilotSettings_kinds" CHECK ("autoKinds" <@ ARRAY['rebind', 'disable']::TEXT[]);

CREATE TABLE "AutopilotFinding" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "automationKey" TEXT,
    "slot" TEXT,
    "message" TEXT NOT NULL,
    "detail" TEXT,
    "fix" TEXT,
    "proposal" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "occurrences" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),
    "appliedAt" TIMESTAMPTZ(3),
    "decidedBy" TEXT,
    CONSTRAINT "AutopilotFinding_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AutopilotFinding_severity" CHECK ("severity" IN ('critical', 'warning', 'info')),
    CONSTRAINT "AutopilotFinding_status" CHECK ("status" IN ('OPEN', 'PREPARED', 'APPLIED', 'DISMISSED', 'RESOLVED')),
    CONSTRAINT "AutopilotFinding_fix" CHECK ("fix" IS NULL OR "fix" IN ('rebind', 'disable')),
    -- Le bot ne reçoit AUCUN droit sur appliedAt / decidedBy : il ne peut donc ni « appliquer » ni « écarter » un constat.
    CONSTRAINT "AutopilotFinding_applied" CHECK ("status" <> 'APPLIED' OR "appliedAt" IS NOT NULL),
    CONSTRAINT "AutopilotFinding_dismissed" CHECK ("status" <> 'DISMISSED' OR "decidedBy" IS NOT NULL)
);
CREATE UNIQUE INDEX "AutopilotFinding_dedupeKey_key" ON "AutopilotFinding"("dedupeKey");
CREATE INDEX "AutopilotFinding_status_lastSeenAt_idx" ON "AutopilotFinding"("status", "lastSeenAt");

-- Rôle dédié NOLOGIN, propriétaire de la fonction de correction automatique : droits minimaux et colonnes limitées.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_autopilot') THEN
    CREATE ROLE robrun_autopilot NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  BEGIN
    EXECUTE 'GRANT robrun_autopilot TO CURRENT_USER';
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
END $$;

GRANT USAGE, CREATE ON SCHEMA public TO robrun_autopilot;
GRANT SELECT ON TABLE "AutopilotSettings", "AutopilotFinding", "AutopilotDecision", "AutomationConfig" TO robrun_autopilot;
GRANT INSERT ON TABLE "AutopilotDecision", "AuditLog" TO robrun_autopilot;
GRANT UPDATE ("status", "appliedAt", "decidedBy") ON TABLE "AutopilotFinding" TO robrun_autopilot;
GRANT UPDATE ("enabled", "channelId", "updatedBy", "updatedAt") ON TABLE "AutomationConfig" TO robrun_autopilot;

CREATE FUNCTION "robrun_autopilot_autofix"(p_finding text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s public."AutopilotSettings"%ROWTYPE;
  f public."AutopilotFinding"%ROWTYPE;
  v_kind text;
  v_target text;
  v_hour int;
  v_day int;
  v_n int;
BEGIN
  SELECT * INTO s FROM public."AutopilotSettings" WHERE "id" = 'autopilot';
  IF NOT FOUND THEN RETURN jsonb_build_object('applied', false, 'reason', 'reglages_absents'); END IF;
  IF s."emergencyStop" THEN RETURN jsonb_build_object('applied', false, 'reason', 'arret_urgence'); END IF;
  IF s."suspended" THEN RETURN jsonb_build_object('applied', false, 'reason', 'suspendu'); END IF;
  IF s."autonomy" <> 'CONTROLLED' THEN RETURN jsonb_build_object('applied', false, 'reason', 'niveau_insuffisant'); END IF;
  SELECT * INTO f FROM public."AutopilotFinding" WHERE "id" = p_finding FOR UPDATE;
  IF NOT FOUND OR f."status" NOT IN ('OPEN', 'PREPARED') OR f."automationKey" IS NULL THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'constat_inapplicable');
  END IF;
  v_kind := f."proposal" ->> 'kind';
  IF v_kind IS NULL OR v_kind NOT IN ('rebind', 'disable') OR NOT (v_kind = ANY (s."autoKinds")) THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'correction_non_autorisee');
  END IF;
  SELECT count(*) INTO v_hour FROM public."AutopilotDecision"
    WHERE "kind" = 'autofix' AND "auto" AND "createdAt" > now() - interval '1 hour';
  SELECT count(*) INTO v_day FROM public."AutopilotDecision"
    WHERE "kind" = 'autofix' AND "auto" AND "createdAt" > now() - interval '1 day';
  IF v_hour >= s."maxAutoPerHour" OR v_day >= s."maxAutoPerDay" THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'limite_atteinte');
  END IF;
  IF v_kind = 'disable' THEN
    UPDATE public."AutomationConfig" SET "enabled" = false, "updatedBy" = 'autopilot', "updatedAt" = now()
      WHERE "key" = f."automationKey" AND "enabled";
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSE
    -- Rattachement : UNIQUEMENT au salon que l'administrateur a lui-même mémorisé pour cet emplacement, vérifié par le bot il y a < 15 min.
    v_target := s."slotChannels" ->> f."slot";
    IF f."slot" IS NULL OR v_target IS NULL OR v_target <> (f."proposal" ->> 'channelId')
       OR (f."proposal" ->> 'verifiedAt')::timestamptz < now() - interval '15 minutes' THEN
      RETURN jsonb_build_object('applied', false, 'reason', 'salon_non_memorise_ou_non_verifie');
    END IF;
    UPDATE public."AutomationConfig" SET "channelId" = v_target, "updatedBy" = 'autopilot', "updatedAt" = now()
      WHERE "key" = f."automationKey" AND "channelId" IS DISTINCT FROM v_target;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  END IF;
  UPDATE public."AutopilotFinding" SET "status" = 'APPLIED', "appliedAt" = now(), "decidedBy" = 'autopilot' WHERE "id" = f."id";
  INSERT INTO public."AutopilotDecision" ("id", "kind", "automationKey", "slot", "auto", "actor", "summary", "details")
    VALUES (gen_random_uuid()::text, 'autofix', f."automationKey", f."slot", true, 'autopilot',
            left(f."message", 300) || ' → correction automatique (' || v_kind || ')', jsonb_build_object('finding', f."id", 'kind', v_kind, 'changed', v_n));
  INSERT INTO public."AuditLog" ("id", "category", "action", "actorName", "targetType", "targetId", "details")
    VALUES (gen_random_uuid()::text, 'SYSTEM', 'autopilot.autofix', 'SMART AUTOPILOT', 'AutomationConfig', f."automationKey",
            jsonb_build_object('kind', v_kind, 'finding', f."id"));
  RETURN jsonb_build_object('applied', true, 'kind', v_kind, 'changed', v_n);
END $$;
ALTER FUNCTION "robrun_autopilot_autofix"(text) OWNER TO robrun_autopilot;
REVOKE ALL ON FUNCTION "robrun_autopilot_autofix"(text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    GRANT UPDATE ("mode", "autonomy", "emergencyStop", "emergencyBy", "emergencyAt", "watchEnabled", "watchIntervalMin", "maxAutoPerHour",
                  "maxAutoPerDay", "autoKinds", "slotChannels", "suspended", "lastAnalysisAt", "lastAppliedAt", "lastWatchAt", "updatedBy", "updatedAt")
      ON TABLE public."AutopilotSettings" TO robrun_app;
    REVOKE ALL ON TABLE public."AutopilotFinding" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AutopilotFinding" TO robrun_app;
    GRANT EXECUTE ON FUNCTION public."robrun_autopilot_autofix"(text) TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AutopilotFinding" FROM robrun_bot;
    GRANT SELECT ON TABLE public."AutopilotFinding" TO robrun_bot;
    GRANT INSERT ("id", "dedupeKey", "code", "severity", "automationKey", "slot", "message", "detail", "fix", "proposal", "status", "occurrences", "firstSeenAt", "lastSeenAt")
      ON TABLE public."AutopilotFinding" TO robrun_bot;
    GRANT UPDATE ("severity", "message", "detail", "fix", "proposal", "status", "occurrences", "lastSeenAt", "resolvedAt")
      ON TABLE public."AutopilotFinding" TO robrun_bot;
    GRANT UPDATE ("lastWatchAt") ON TABLE public."AutopilotSettings" TO robrun_bot;
    GRANT EXECUTE ON FUNCTION public."robrun_autopilot_autofix"(text) TO robrun_bot;
  END IF;
END $$;
