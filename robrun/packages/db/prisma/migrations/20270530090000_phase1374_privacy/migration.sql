-- PHASE 13.7.4 — RGPD du DISCORD CONTROL CENTER (correctif de la revue de sécurité : tables nouvelles hors de la chaîne d'effacement).
-- L'effacement d'un membre (robrun_privacy_anonymize, même pseudonyme partout) :
--   • ModerationCase : le membre visé perd son identifiant, son libellé et le motif libre (l'action, la date et l'acteur restent : historique
--     de modération en ajout seul — le déclencheur n'autorise le rôle d'effacement qu'à ces trois colonnes, jamais au statut ni à la date) ;
--   • ModerationReport : identifiant visé pseudonymisé ; note libre effacée si le membre est visé ou auteur du signalement ;
--   • annonces programmées du membre : texte et sondage vidés, annonce encore programmée = annulée (rien ne partira) ;
--   • brouillons du membre supprimés ; modèles partagés conservés sans auteur ; favoris et lectures (DiscordCenterPref) supprimés.
-- Les contraintes de forme exigent un identifiant de 17 à 20 chiffres : l'identifiant visé est remplacé par une valeur neutre (17 zéros).
-- `DiscordCenterMessage` (journal sans contenu : identifiants seulement) n'est pas modifié. Les `discord_center.*` et `moderation.*` du
-- journal d'audit ne figurent PAS dans la liste de purge (`robrun_privacy_audit_purgeable` : SYNC et quelques actions SYSTEM nommées).

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, UPDATE ("targetDiscordId", "targetLabel", "reason") ON TABLE public."ModerationCase" TO robrun_privacy;
    GRANT SELECT, UPDATE ("targetDiscordId", "note") ON TABLE public."ModerationReport" TO robrun_privacy;
    GRANT SELECT, UPDATE ("title", "compose", "poll", "status", "cancelledAt", "updatedAt") ON TABLE public."DiscordScheduledAnnouncement" TO robrun_privacy;
    GRANT SELECT, UPDATE ("createdBy"), DELETE ON TABLE public."DiscordCenterDraft" TO robrun_privacy;
    GRANT SELECT, DELETE ON TABLE public."DiscordCenterPref" TO robrun_privacy;
  END IF;
END $$;

-- Le rôle d'effacement peut pseudonymiser le membre visé (trois colonnes) même sur une sanction terminée ; tout le reste reste interdit.
CREATE OR REPLACE FUNCTION "ModerationCase_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ModerationCase est en ajout seul : suppression refusée';
  END IF;
  IF current_user = 'robrun_privacy' THEN
    IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."action" IS DISTINCT FROM OLD."action" OR NEW."status" IS DISTINCT FROM OLD."status"
       OR NEW."reasonId" IS DISTINCT FROM OLD."reasonId" OR NEW."actorUserId" IS DISTINCT FROM OLD."actorUserId"
       OR NEW."channelId" IS DISTINCT FROM OLD."channelId" OR NEW."messageId" IS DISTINCT FROM OLD."messageId"
       OR NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt" OR NEW."errorCode" IS DISTINCT FROM OLD."errorCode"
       OR NEW."idempotencyKey" IS DISTINCT FROM OLD."idempotencyKey" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
       OR NEW."appliedAt" IS DISTINCT FROM OLD."appliedAt" THEN
      RAISE EXCEPTION 'ModerationCase : l''effacement ne peut modifier que l''identité de la personne visée et le motif';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."status" <> 'PENDING' THEN
    RAISE EXCEPTION 'ModerationCase : une sanction terminée ne peut plus être modifiée';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."action" IS DISTINCT FROM OLD."action"
     OR NEW."targetDiscordId" IS DISTINCT FROM OLD."targetDiscordId" OR NEW."targetLabel" IS DISTINCT FROM OLD."targetLabel"
     OR NEW."reasonId" IS DISTINCT FROM OLD."reasonId" OR NEW."reason" IS DISTINCT FROM OLD."reason"
     OR NEW."actorUserId" IS DISTINCT FROM OLD."actorUserId" OR NEW."channelId" IS DISTINCT FROM OLD."channelId"
     OR NEW."messageId" IS DISTINCT FROM OLD."messageId" OR NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt"
     OR NEW."idempotencyKey" IS DISTINCT FROM OLD."idempotencyKey" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'ModerationCase : seuls le statut, le code d''erreur et la date d''application peuvent changer';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p1374";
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
  v_res := public.robrun_privacy_anonymize_p1374(p_subject, p_scrub);
  v_pseudo := v_res->>'pseudonym';
  IF v_pseudo IS NOT NULL THEN
    UPDATE public."ModerationCase" SET "targetDiscordId" = '00000000000000000', "targetLabel" = 'Membre supprimé', "reason" = '[supprimé]'
      WHERE "targetDiscordId" = p_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."ModerationReport" SET "targetDiscordId" = CASE WHEN "targetDiscordId" = p_subject THEN '00000000000000000' ELSE "targetDiscordId" END,
        "note" = '[supprimé]'
      WHERE "targetDiscordId" = p_subject OR (v_uid IS NOT NULL AND "reporterUserId" = v_uid);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    IF v_uid IS NOT NULL THEN
      UPDATE public."DiscordScheduledAnnouncement"
        SET "title" = 'Annonce supprimée', "compose" = '{"content":""}'::jsonb, "poll" = NULL,
            "status" = CASE WHEN "status" IN ('SCHEDULED', 'PUBLISHING') THEN 'CANCELLED' ELSE "status" END,
            "cancelledAt" = CASE WHEN "status" IN ('SCHEDULED', 'PUBLISHING') THEN now() ELSE "cancelledAt" END,
            "updatedAt" = now()
        WHERE "actorUserId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      DELETE FROM public."DiscordCenterDraft" WHERE "createdBy" = v_uid AND "kind" <> 'TEMPLATE';
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      UPDATE public."DiscordCenterDraft" SET "createdBy" = NULL WHERE "createdBy" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
      DELETE FROM public."DiscordCenterPref" WHERE "userId" = v_uid;
      GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    END IF;
    v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('DiscordControlCenter', v_total));
  END IF;
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p1374"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p1374"(text, boolean) FROM PUBLIC;
