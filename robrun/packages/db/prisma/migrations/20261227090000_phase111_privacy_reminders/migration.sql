-- Phase 11.1 : les tables de rappels privés entrent dans le périmètre RGPD (effacement, départ prolongé d'un membre).
-- Conservation : l'historique des rappels est conservé tant que le membre fait partie du clan (il sert l'anti-spam : délai et nombre
-- maximal de rappels) ; il est supprimé avec la fiche du membre (effacement demandé ou purge des anciens membres, qui passent par
-- `robrun_privacy_anonymize`). Aucune durée n'est inventée : la durée de conservation des anciens membres reste celle du réglage RGPD.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, UPDATE, DELETE ON TABLE public."ReminderDelivery" TO robrun_privacy;
    GRANT SELECT, DELETE ON TABLE public."ReminderOptOut" TO robrun_privacy;
    GRANT SELECT, UPDATE ON TABLE public."ReminderSettings" TO robrun_privacy;
  END IF;
END $$;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p11";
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
  -- L'identifiant interne doit être lu AVANT l'effacement de la fiche (réalisé par la fonction précédente).
  SELECT "id" INTO v_uid FROM public."User" WHERE "discordId" = p_subject;
  v_res := public.robrun_privacy_anonymize_p11(p_subject, p_scrub);
  IF v_uid IS NOT NULL THEN
    DELETE FROM public."ReminderDelivery" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."ReminderOptOut" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    -- Le membre n'est plus l'auteur d'aucune mise en file ; s'il avait activé l'envoi automatique, celui-ci est coupé.
    UPDATE public."ReminderDelivery" SET "actorUserId" = NULL WHERE "actorUserId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."ReminderSettings" SET
      "autoEnabled" = CASE WHEN "autoEnabledById" = v_uid THEN false ELSE "autoEnabled" END,
      "autoEnabledById" = CASE WHEN "autoEnabledById" = v_uid THEN NULL ELSE "autoEnabledById" END,
      "updatedById" = CASE WHEN "updatedById" = v_uid THEN NULL ELSE "updatedById" END
      WHERE "autoEnabledById" = v_uid OR "updatedById" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('Reminder*', v_total));
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p11"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p11"(text, boolean) FROM PUBLIC;
