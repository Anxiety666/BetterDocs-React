-- PHASE 13.7.5 — RGPD du SERVER MANAGER : les tables nouvelles entrent dans la chaîne d'effacement (robrun_privacy_anonymize).
-- Effacement d'un membre (même pseudonyme partout) :
--   • progression d'intégration supprimée ; salons vocaux temporaires : propriétaire remplacé par une valeur neutre (17 zéros) ;
--   • tickets ouverts par le membre : identifiant neutre, sujet et réponses du formulaire vidés (statut, dates, catégorie conservés) ;
--   • historique des tickets (ajout seul) : seuls l'identifiant Discord et le détail de l'acteur sont retirés ;
--   • candidatures : identifiant neutre, réponses vidées, notes internes du candidat remplacées ; décideur, auteur de notes,
--     assigné et auteur de sauvegarde = NULL pour l'administrateur effacé.
-- `ManagerAction` ne contient que l'identifiant interne de l'acteur (jamais de nom ni de contenu) : conservé (journal des écritures).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, DELETE ON TABLE public."OnboardingProgress" TO robrun_privacy;
    GRANT SELECT, UPDATE ("ownerDiscordId") ON TABLE public."TempVoiceChannel" TO robrun_privacy;
    GRANT SELECT, UPDATE ("openerDiscordId", "subject", "answers", "assigneeUserId") ON TABLE public."Ticket" TO robrun_privacy;
    GRANT SELECT, UPDATE ("actorDiscordId", "actorUserId", "detail") ON TABLE public."TicketEvent" TO robrun_privacy;
    GRANT SELECT, UPDATE ("applicantDiscordId", "answers", "decidedByUserId", "publicReason") ON TABLE public."Application" TO robrun_privacy;
    GRANT SELECT, UPDATE ("authorUserId", "text") ON TABLE public."ApplicationNote" TO robrun_privacy;
    GRANT SELECT, UPDATE ("createdByUserId") ON TABLE public."StructureBackup" TO robrun_privacy;
    GRANT SELECT, UPDATE ("updatedBy") ON TABLE public."ManagerSettings", public."WelcomeConfig", public."RecruitmentConfig", public."TempVoiceConfig" TO robrun_privacy;
  END IF;
END $$;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p1375";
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
  v_res := public.robrun_privacy_anonymize_p1375(p_subject, p_scrub);
  v_pseudo := v_res->>'pseudonym';
  IF v_pseudo IS NOT NULL THEN
    DELETE FROM public."OnboardingProgress" WHERE "discordId" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."TempVoiceChannel" SET "ownerDiscordId" = '00000000000000000' WHERE "ownerDiscordId" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."TicketEvent" SET "actorDiscordId" = NULL, "detail" = NULL
      WHERE "actorDiscordId" = p_subject OR "ticketId" IN (SELECT "id" FROM public."Ticket" WHERE "openerDiscordId" = p_subject);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."Ticket" SET "openerDiscordId" = '00000000000000000', "subject" = '[supprimé]', "answers" = '[]'::jsonb
      WHERE "openerDiscordId" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."ApplicationNote" SET "text" = '[supprimé]'
      WHERE "applicationId" IN (SELECT "id" FROM public."Application" WHERE "applicantDiscordId" = p_subject);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."Application" SET "applicantDiscordId" = '00000000000000000', "answers" = '[]'::jsonb, "publicReason" = NULL
      WHERE "applicantDiscordId" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    IF v_uid IS NOT NULL THEN
      UPDATE public."TicketEvent" SET "actorUserId" = NULL WHERE "actorUserId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      UPDATE public."Ticket" SET "assigneeUserId" = NULL WHERE "assigneeUserId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      UPDATE public."Application" SET "decidedByUserId" = NULL WHERE "decidedByUserId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      UPDATE public."ApplicationNote" SET "authorUserId" = NULL WHERE "authorUserId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      UPDATE public."StructureBackup" SET "createdByUserId" = NULL WHERE "createdByUserId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      UPDATE public."ManagerSettings" SET "updatedBy" = NULL WHERE "updatedBy" = v_uid;
      UPDATE public."WelcomeConfig" SET "updatedBy" = NULL WHERE "updatedBy" = v_uid;
      UPDATE public."RecruitmentConfig" SET "updatedBy" = NULL WHERE "updatedBy" = v_uid;
      UPDATE public."TempVoiceConfig" SET "updatedBy" = NULL WHERE "updatedBy" = v_uid;
    END IF;
    v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('DiscordServerManager', v_total));
  END IF;
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p1375"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p1375"(text, boolean) FROM PUBLIC;
