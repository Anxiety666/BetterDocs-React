-- PHASE 13.7.5 (durcissement, suite de la revue de sécurité) — migration additive ; les migrations déjà appliquées ne sont pas modifiées.
--
-- 1. Un seul salon vocal temporaire par propriétaire, GARANTI PAR LA BASE (index unique partiel).
--    Données existantes : si un propriétaire a plusieurs lignes (course antérieure), la plus récente est conservée ; les autres lignes
--    passent au propriétaire neutre (17 zéros, déjà utilisé par l'effacement RGPD) : le salon Discord n'est jamais supprimé, il devient
--    un salon sans propriétaire que le bot supprime quand il est vide. La valeur neutre est exclue de l'index.
-- 2. Limite de tickets ouverts par membre garantie en CONCURRENCE : déclencheur BEFORE INSERT sous verrou consultatif par demandeur
--    (3 tickets non fermés au plus ; le demandeur neutre des tickets anonymisés n'est pas limité). Les tickets existants ne sont pas touchés.
-- 3. RGPD : le motif de clôture libre (Ticket.closeReason) est effacé à l'anonymisation des tickets du membre.

UPDATE public."TempVoiceChannel" t
SET "ownerDiscordId" = '00000000000000000'
WHERE t."ownerDiscordId" <> '00000000000000000'
  AND EXISTS (
    SELECT 1 FROM public."TempVoiceChannel" n
    WHERE n."ownerDiscordId" = t."ownerDiscordId"
      AND (n."createdAt" > t."createdAt" OR (n."createdAt" = t."createdAt" AND n."channelId" > t."channelId"))
  );

CREATE UNIQUE INDEX "TempVoiceChannel_owner_unique"
  ON public."TempVoiceChannel" ("ownerDiscordId")
  WHERE "ownerDiscordId" <> '00000000000000000';

CREATE FUNCTION public."robrun_ticket_open_limit"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_open integer;
BEGIN
  IF NEW."status" = 'CLOSED' OR NEW."openerDiscordId" = '00000000000000000' THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ticket-open:' || NEW."openerDiscordId", 0));
  SELECT count(*) INTO v_open FROM public."Ticket"
    WHERE "openerDiscordId" = NEW."openerDiscordId" AND "status" <> 'CLOSED';
  IF v_open >= 3 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Trop de tickets ouverts pour ce membre (ticket_limit)';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "Ticket_open_limit" BEFORE INSERT ON public."Ticket"
  FOR EACH ROW EXECUTE FUNCTION public."robrun_ticket_open_limit"();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, UPDATE ("closeReason") ON TABLE public."Ticket" TO robrun_privacy;
  END IF;
END $$;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p1375b";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_n bigint := 0;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  -- Avant la fonction précédente : elle remplace l'identifiant du demandeur, ce qui ferait perdre le lien.
  UPDATE public."Ticket" SET "closeReason" = NULL WHERE "openerDiscordId" = p_subject AND "closeReason" IS NOT NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_res := public.robrun_privacy_anonymize_p1375b(p_subject, p_scrub);
  IF v_res->>'pseudonym' IS NOT NULL AND v_n > 0 THEN
    v_res := jsonb_set(
      v_res, '{counts}',
      (v_res->'counts') || jsonb_build_object('DiscordServerManager', COALESCE((v_res->'counts'->>'DiscordServerManager')::bigint, 0) + v_n)
    );
  END IF;
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p1375b"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p1375b"(text, boolean) FROM PUBLIC;
