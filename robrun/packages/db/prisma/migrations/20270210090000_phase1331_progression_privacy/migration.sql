-- Phase 13.3.1 : pseudonymisation RGPD des ACTEURS d'administration de la progression (additif ; aucune donnée existante modifiée).
-- Quand un administrateur est effacé, son identifiant Discord disparaît des écritures qu'il a faites sur d'AUTRES membres ou sur la
-- configuration : le même pseudonyme est utilisé partout (traçabilité conservée : « le même acteur »), jamais l'identité réelle.
-- Le registre d'expérience reste en ajout seul : seul le rôle d'effacement peut remplacer l'identité de l'acteur (jamais un montant).

GRANT SELECT ON TABLE public."ProgressionSettings", public."XpRuleOverride", public."Season", public."Challenge", public."CollectiveGoal" TO robrun_privacy;
GRANT UPDATE ("actorDiscordId") ON TABLE public."XpEvent" TO robrun_privacy;
GRANT UPDATE ("updatedBy", "historyLog") ON TABLE public."ProgressionSettings" TO robrun_privacy;
GRANT UPDATE ("updatedBy") ON TABLE public."XpRuleOverride" TO robrun_privacy;
GRANT UPDATE ("createdBy") ON TABLE public."Season", public."Challenge", public."CollectiveGoal" TO robrun_privacy;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p1331";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_pseudo text;
  v_n bigint;
  v_total bigint := 0;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  v_res := public.robrun_privacy_anonymize_p1331(p_subject, p_scrub);
  v_pseudo := v_res->>'pseudonym';
  IF v_pseudo IS NOT NULL THEN
    UPDATE public."XpEvent" SET "actorDiscordId" = v_pseudo WHERE "actorDiscordId" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."ProgressionSettings" SET "updatedBy" = v_pseudo WHERE "updatedBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."ProgressionSettings"
       SET "historyLog" = (
         SELECT COALESCE(jsonb_agg(CASE WHEN e->>'by' = p_subject THEN jsonb_set(e, '{by}', to_jsonb(v_pseudo)) ELSE e END), '[]'::jsonb)
         FROM jsonb_array_elements("historyLog") e
       )
     WHERE "historyLog"::text LIKE '%' || p_subject || '%';
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."XpRuleOverride" SET "updatedBy" = v_pseudo WHERE "updatedBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."Season" SET "createdBy" = v_pseudo WHERE "createdBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."Challenge" SET "createdBy" = v_pseudo WHERE "createdBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."CollectiveGoal" SET "createdBy" = v_pseudo WHERE "createdBy" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('ProgressionActeurs', v_total));
  END IF;
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p1331"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p1331"(text, boolean) FROM PUBLIC;
