-- Durcissement 13.7.7 (suite, revue de sécurité) de la correction automatique SMART AUTOPILOT :
--  * les plafonds horaire/journalier étaient comptés sans verrou : deux appels simultanés pouvaient les dépasser.
--    Un verrou advisory transactionnel sérialise désormais les corrections ET relit les réglages (arrêt d'urgence,
--    suspension, niveau) APRÈS l'obtention du verrou ;
--  * « applied » ne valait « vrai » que si une ligne avait réellement changé : si rien n'a changé (déjà conforme),
--    la fonction répond applied=false, raison « deja_conforme », sans marquer le constat ni consommer le plafond.
-- Migration additive : seule la fonction est remplacée (mêmes droits, mêmes garde-fous que 20270703090000).
CREATE OR REPLACE FUNCTION "robrun_autopilot_autofix"(p_finding text) RETURNS jsonb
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
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('robrun:autopilot:autofix', 0));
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
            jsonb_build_object('finding', f."id", 'kind', v_kind, 'changed', v_n, 'authorizedBy', s."updatedBy"));
  INSERT INTO public."AuditLog" ("id", "category", "action", "actorName", "targetType", "targetId", "details")
    VALUES (gen_random_uuid()::text, 'SYSTEM', 'autopilot.autofix', 'SMART AUTOPILOT', 'AutomationConfig', f."automationKey",
            jsonb_build_object('kind', v_kind, 'finding', f."id", 'authorizedBy', s."updatedBy"));
  RETURN jsonb_build_object('applied', true, 'kind', v_kind, 'changed', v_n);
END $$;
