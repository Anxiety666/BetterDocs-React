-- Mandat d'autonomie vérifié EN BASE (revue de sécurité 13.7.7, risque « mandat non appliqué côté SQL »).
-- La fonction de correction automatique relit, SOUS le verrou advisory et dans la même transaction que l'écriture, le dernier
-- administrateur ayant réglé l'autonomie (journal AutopilotDecision, ajout seul) : il doit être toujours membre du serveur
-- ET détenir (par ses rôles en cache) « automation.manage » et « discord.channels.manage », ou figurer dans la liste
-- des administrateurs principaux transmise par le bot (cette liste vient de l'environnement, elle n'existe pas en base).
-- Une révocation validée avant l'écriture est donc toujours respectée, quelle que soit la boucle appelante.
-- Migration additive : l'ancienne signature (text) est remplacée par (text, text[]) ; mêmes droits et garde-fous que 20270704090000.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_autopilot') THEN
    GRANT SELECT ("discordId", "inGuild", "roleIds") ON TABLE public."User" TO robrun_autopilot;
    GRANT SELECT ("roleId", "permission") ON TABLE public."RolePermission" TO robrun_autopilot;
  END IF;
END $$;

DROP FUNCTION IF EXISTS public."robrun_autopilot_autofix"(text);

CREATE FUNCTION "robrun_autopilot_autofix"(p_finding text, p_owners text[] DEFAULT '{}'::text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s public."AutopilotSettings"%ROWTYPE;
  f public."AutopilotFinding"%ROWTYPE;
  v_kind text;
  v_target text;
  v_proposed text;
  v_verified timestamptz;
  v_hour int;
  v_day int;
  v_n int;
  v_holder text;
  v_in boolean;
  v_roles text[];
  v_held int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('robrun:autopilot:autofix', 0));
  SELECT * INTO s FROM public."AutopilotSettings" WHERE "id" = 'autopilot';
  IF NOT FOUND THEN RETURN jsonb_build_object('applied', false, 'reason', 'reglages_absents'); END IF;
  IF s."emergencyStop" THEN RETURN jsonb_build_object('applied', false, 'reason', 'arret_urgence'); END IF;
  IF s."suspended" THEN RETURN jsonb_build_object('applied', false, 'reason', 'suspendu'); END IF;
  IF s."autonomy" <> 'CONTROLLED' THEN RETURN jsonb_build_object('applied', false, 'reason', 'niveau_insuffisant'); END IF;

  -- Mandat : relu sous verrou, dans la transaction de l'écriture.
  SELECT "actor" INTO v_holder FROM public."AutopilotDecision"
    WHERE "kind" = 'autonomy' AND NOT "auto" ORDER BY "createdAt" DESC LIMIT 1;
  IF v_holder IS NULL THEN RETURN jsonb_build_object('applied', false, 'reason', 'mandat_invalide'); END IF;
  SELECT "inGuild", "roleIds" INTO v_in, v_roles FROM public."User" WHERE "discordId" = v_holder;
  IF NOT FOUND OR v_in IS NOT TRUE THEN RETURN jsonb_build_object('applied', false, 'reason', 'mandat_invalide'); END IF;
  IF NOT (v_holder = ANY (COALESCE(p_owners, '{}'::text[]))) THEN
    SELECT count(DISTINCT "permission") INTO v_held FROM public."RolePermission"
      WHERE "roleId" = ANY (COALESCE(v_roles, '{}'::text[])) AND "permission" IN ('automation.manage', 'discord.channels.manage');
    IF v_held < 2 THEN RETURN jsonb_build_object('applied', false, 'reason', 'mandat_invalide'); END IF;
  END IF;

  SELECT * INTO f FROM public."AutopilotFinding" WHERE "id" = p_finding FOR UPDATE;
  IF NOT FOUND OR f."status" NOT IN ('OPEN', 'PREPARED') OR f."automationKey" IS NULL THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'constat_inapplicable');
  END IF;
  v_kind := f."proposal" ->> 'kind';
  IF v_kind IS NULL OR v_kind NOT IN ('rebind', 'disable') OR NOT (v_kind = ANY (s."autoKinds"))
     OR f."fix" IS DISTINCT FROM v_kind THEN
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
    v_target := s."slotChannels" ->> f."slot";
    v_proposed := f."proposal" ->> 'channelId';
    BEGIN
      v_verified := (f."proposal" ->> 'verifiedAt')::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      v_verified := NULL;
    END;
    IF f."slot" IS NULL OR v_target IS NULL OR v_proposed IS NULL OR v_verified IS NULL
       OR v_target <> v_proposed OR v_verified < now() - interval '15 minutes' OR v_verified > now() + interval '1 minute' THEN
      RETURN jsonb_build_object('applied', false, 'reason', 'salon_non_memorise_ou_non_verifie');
    END IF;
    UPDATE public."AutomationConfig" SET "channelId" = v_target, "updatedBy" = 'autopilot', "updatedAt" = now()
      WHERE "key" = f."automationKey" AND "channelId" IS DISTINCT FROM v_target;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  END IF;
  IF v_n = 0 THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'deja_conforme');
  END IF;
  UPDATE public."AutopilotFinding" SET "status" = 'APPLIED', "appliedAt" = now(), "decidedBy" = 'autopilot' WHERE "id" = f."id";
  INSERT INTO public."AutopilotDecision" ("id", "kind", "automationKey", "slot", "auto", "actor", "summary", "details")
    VALUES (gen_random_uuid()::text, 'autofix', f."automationKey", f."slot", true, 'autopilot',
            left(f."message", 300) || ' → correction automatique (' || v_kind || ')',
            jsonb_build_object('finding', f."id", 'kind', v_kind, 'changed', v_n, 'authorizedBy', v_holder));
  INSERT INTO public."AuditLog" ("id", "category", "action", "actorName", "targetType", "targetId", "details")
    VALUES (gen_random_uuid()::text, 'SYSTEM', 'autopilot.autofix', 'SMART AUTOPILOT', 'AutomationConfig', f."automationKey",
            jsonb_build_object('kind', v_kind, 'finding', f."id", 'authorizedBy', v_holder));
  RETURN jsonb_build_object('applied', true, 'kind', v_kind, 'changed', v_n);
END $$;

-- Le changement de propriétaire exige CREATE sur le schéma pour le nouveau propriétaire : accordé le temps de la commande.
GRANT CREATE ON SCHEMA public TO robrun_autopilot;
ALTER FUNCTION "robrun_autopilot_autofix"(text, text[]) OWNER TO robrun_autopilot;
REVOKE CREATE ON SCHEMA public FROM robrun_autopilot;
REVOKE ALL ON FUNCTION "robrun_autopilot_autofix"(text, text[]) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    GRANT EXECUTE ON FUNCTION public."robrun_autopilot_autofix"(text, text[]) TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    GRANT EXECUTE ON FUNCTION public."robrun_autopilot_autofix"(text, text[]) TO robrun_bot;
  END IF;
END $$;
