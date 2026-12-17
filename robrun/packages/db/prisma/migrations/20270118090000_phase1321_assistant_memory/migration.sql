-- Phase 13.2.1 : mémoire personnelle de l'assistant (préférences de jeu du MEMBRE), isolée, désactivable, effaçable (RGPD).
-- Migration additive : aucune donnée existante modifiée. Contenu stocké : budget, taille d'équipe, niveau, objectifs (liste fermée) et
-- libellés d'équipement saisis par le membre — jamais d'identité, de donnée de clan ni de texte de conversation.
ALTER TABLE "AssistantPreference"
  ADD COLUMN "memoryOn"    BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "memory"      JSONB   NOT NULL DEFAULT '{}',
  ADD COLUMN "aiPrefs"     BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "discordSync" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AssistantPreference"
  ADD CONSTRAINT "AssistantPreference_memory_size" CHECK (pg_column_size("memory") <= 4096);

-- Copie destinée au bot, écrite par le site SEULEMENT quand le membre a activé la continuité site ↔ Discord ; supprimée dès qu'il la coupe,
-- qu'il efface sa mémoire ou qu'il est effacé (RGPD). Le bot n'a qu'un droit de LECTURE sur cette table, aucun sur la table source.
CREATE TABLE "AssistantDiscordMemory" (
  "userId"    TEXT NOT NULL,
  "memory"    JSONB NOT NULL DEFAULT '{}',
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssistantDiscordMemory_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "AssistantDiscordMemory_size" CHECK (pg_column_size("memory") <= 4096)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."AssistantDiscordMemory" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AssistantDiscordMemory" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AssistantDiscordMemory" FROM robrun_bot;
    GRANT SELECT ON TABLE public."AssistantDiscordMemory" TO robrun_bot;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, DELETE ON TABLE public."AssistantDiscordMemory" TO robrun_privacy;
  END IF;
END $$;

-- RGPD : l'effacement d'un membre supprime aussi la copie destinée au bot (la ligne AssistantPreference l'est déjà par la fonction p12).
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p1321";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_uid text;
  v_n bigint;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  SELECT "id" INTO v_uid FROM public."User" WHERE "discordId" = p_subject;
  v_res := public.robrun_privacy_anonymize_p1321(p_subject, p_scrub);
  IF v_uid IS NOT NULL THEN
    DELETE FROM public."AssistantDiscordMemory" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('AssistantMemory*', v_n));
  END IF;
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p1321"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p1321"(text, boolean) FROM PUBLIC;
