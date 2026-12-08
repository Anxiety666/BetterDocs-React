-- Phase 8.3 — stabilisation des finances. Migration ADDITIVE : aucune donnée financière, aucun solde ni aucune ligne existante n'est modifié.
-- (1) Protège messageId / sentAt / sessionId de la file de notifications ; (2) intègre FinancialNotificationSettings.updatedBy au RGPD.

-- (1) La phase 8.2 laissait messageId, sentAt et sessionId modifiables. Désormais :
--   - sessionId est figé dès la création ;
--   - messageId et sentAt n'existent QUE sur une ligne envoyée (SENT), s'écrivent une seule fois, ensemble, puis ne changent plus ;
--   - à la création, une ligne ne porte ni messageId ni sentAt (et ne naît pas SENT).
CREATE OR REPLACE FUNCTION "FinancialNotification_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une notification financière ne se supprime pas' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."messageId" IS NOT NULL OR NEW."sentAt" IS NOT NULL OR NEW."status" = 'SENT' THEN
      RAISE EXCEPTION 'Une notification naît en attente, sans message ni date d''envoi' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."sourceType" IS DISTINCT FROM OLD."sourceType" OR NEW."sourceId" IS DISTINCT FROM OLD."sourceId"
     OR NEW."eventKey" IS DISTINCT FROM OLD."eventKey" OR NEW."eventKind" IS DISTINCT FROM OLD."eventKind"
     OR NEW."channelKind" IS DISTINCT FROM OLD."channelKind" OR NEW."nonce" IS DISTINCT FROM OLD."nonce"
     OR NEW."sessionId" IS DISTINCT FROM OLD."sessionId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'Seul l''état d''envoi d''une notification peut changer' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Un message déjà envoyé ne repasse jamais en attente, et son message / sa date sont définitifs.
  IF OLD."status" = 'SENT' AND (NEW."status" IS DISTINCT FROM 'SENT' OR NEW."messageId" IS DISTINCT FROM OLD."messageId"
     OR NEW."sentAt" IS DISTINCT FROM OLD."sentAt") THEN
    RAISE EXCEPTION 'Une notification déjà envoyée ne peut plus être rejouée ni modifiée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" IS DISTINCT FROM 'SENT' THEN
    IF NEW."status" = 'SENT' AND (NEW."messageId" IS NULL OR NEW."sentAt" IS NULL) THEN
      RAISE EXCEPTION 'Une notification envoyée porte son message et sa date d''envoi' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW."status" IS DISTINCT FROM 'SENT' AND (NEW."messageId" IS NOT NULL OR NEW."sentAt" IS NOT NULL) THEN
      RAISE EXCEPTION 'Un message ne s''enregistre que sur une notification envoyée' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "FinancialNotification_guard" ON "FinancialNotification";
CREATE TRIGGER "FinancialNotification_guard" BEFORE INSERT OR UPDATE OR DELETE ON "FinancialNotification" FOR EACH ROW EXECUTE FUNCTION "FinancialNotification_guard"();

-- (2) RGPD : updatedBy (nom du dernier administrateur ayant modifié les réglages) est remplacé par le libellé anonyme à l'effacement.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, UPDATE ON TABLE public."FinancialNotificationSettings" TO robrun_privacy;
  END IF;
END $$;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p81";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_label text;
  v_names text[] := ARRAY[]::text[];
  v_nm text;
  v_u public."User"%ROWTYPE;
  v_n bigint;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  -- Les noms sont relevés AVANT l'anonymisation de la ligne User.
  SELECT * INTO v_u FROM public."User" WHERE "discordId" = p_subject;
  IF FOUND THEN
    FOREACH v_nm IN ARRAY ARRAY[v_u."username", v_u."globalName", v_u."robPseudo"] LOOP
      IF v_nm IS NOT NULL AND btrim(v_nm) <> '' THEN v_names := v_names || btrim(v_nm); END IF;
    END LOOP;
  END IF;

  v_res := public.robrun_privacy_anonymize_p81(p_subject, p_scrub);
  v_label := 'Ancien membre #' || substr(v_res->>'pseudonym', 6, 4);
  UPDATE public."FinancialNotificationSettings" SET "updatedBy" = v_label
  WHERE "updatedBy" = p_subject OR (cardinality(v_names) > 0 AND "updatedBy" = ANY (v_names));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('FinancialNotificationSettings', v_n));
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p81"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p81"(text, boolean) FROM PUBLIC;
