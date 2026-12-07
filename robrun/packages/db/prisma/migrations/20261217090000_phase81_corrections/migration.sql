-- Phase 8.1 — corrections financières. Migration ADDITIVE : une table de traçabilité pour les deux seules opérations qui CRÉENT une
-- écriture (ajout, reprise après annulation). Corriger, retirer un montant et annuler réutilisent les révisions existantes
-- (ContributionRevision / TreasuryEntryRevision : valeurs avant/après, motif, auteur, date). Aucune donnée existante n'est modifiée.

CREATE TABLE "FinancialCorrection" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT,
  -- MEMBER = comptabilité individuelle (Contribution) ; BANK = mouvements de la banque du clan (TreasuryEntry). Jamais les deux.
  "scope" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "memberDiscordId" TEXT,
  "contributionId" TEXT,
  "entryId" TEXT,
  "redoOfContributionId" TEXT,
  "redoOfEntryId" TEXT,
  "reason" TEXT NOT NULL,
  "byDiscordId" TEXT NOT NULL,
  "byName" TEXT NOT NULL,
  "at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "FinancialCorrection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinancialCorrection_scope" CHECK ("scope" IN ('MEMBER', 'BANK')),
  CONSTRAINT "FinancialCorrection_action" CHECK ("action" IN ('ADD', 'REDO')),
  CONSTRAINT "FinancialCorrection_reason_length" CHECK (char_length("reason") BETWEEN 5 AND 300),
  CONSTRAINT "FinancialCorrection_one_scope" CHECK (
    ("scope" = 'MEMBER' AND "contributionId" IS NOT NULL AND "entryId" IS NULL AND "redoOfEntryId" IS NULL AND "memberDiscordId" IS NOT NULL)
    OR ("scope" = 'BANK' AND "entryId" IS NOT NULL AND "contributionId" IS NULL AND "redoOfContributionId" IS NULL)
  ),
  CONSTRAINT "FinancialCorrection_redo_target" CHECK (("action" = 'REDO') = ("redoOfContributionId" IS NOT NULL OR "redoOfEntryId" IS NOT NULL))
);
CREATE UNIQUE INDEX "FinancialCorrection_contributionId_key" ON "FinancialCorrection"("contributionId");
CREATE UNIQUE INDEX "FinancialCorrection_entryId_key" ON "FinancialCorrection"("entryId");
-- Une écriture annulée ne peut être refaite QU'UNE fois : interdit par la base (double reprise impossible, même en concurrence).
CREATE UNIQUE INDEX "FinancialCorrection_redoOfContributionId_key" ON "FinancialCorrection"("redoOfContributionId");
CREATE UNIQUE INDEX "FinancialCorrection_redoOfEntryId_key" ON "FinancialCorrection"("redoOfEntryId");
CREATE INDEX "FinancialCorrection_sessionId_at_idx" ON "FinancialCorrection"("sessionId", "at");
CREATE INDEX "FinancialCorrection_memberDiscordId_at_idx" ON "FinancialCorrection"("memberDiscordId", "at");

ALTER TABLE "FinancialCorrection" ADD CONSTRAINT "FinancialCorrection_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinancialCorrection" ADD CONSTRAINT "FinancialCorrection_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "Contribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinancialCorrection" ADD CONSTRAINT "FinancialCorrection_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "TreasuryEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinancialCorrection" ADD CONSTRAINT "FinancialCorrection_redoOfContributionId_fkey" FOREIGN KEY ("redoOfContributionId") REFERENCES "Contribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinancialCorrection" ADD CONSTRAINT "FinancialCorrection_redoOfEntryId_fkey" FOREIGN KEY ("redoOfEntryId") REFERENCES "TreasuryEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rattachement à la session ACTIVE (même mécanisme que les écritures financières : verrou partagé, refus si une session se clôture).
CREATE TRIGGER "FinancialCorrection_session_assign" BEFORE INSERT ON "FinancialCorrection" FOR EACH ROW EXECUTE FUNCTION "robrun_session_assign"();

-- Une reprise ne vise qu'une écriture ANNULÉE de la MÊME session (la nouvelle écriture n'est jamais rattachée à une archive).
-- (Le déclencheur s'appelle « session_check » pour s'exécuter APRÈS « session_assign » : l'ordre est alphabétique.)
CREATE FUNCTION "FinancialCorrection_check"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_status text;
  v_session text;
  v_member text;
BEGIN
  IF NEW."redoOfContributionId" IS NOT NULL THEN
    SELECT "status", "sessionId", "memberDiscordId" INTO v_status, v_session, v_member FROM public."Contribution" WHERE "id" = NEW."redoOfContributionId";
    IF v_status IS DISTINCT FROM 'CANCELLED' THEN
      RAISE EXCEPTION 'Seule une écriture annulée peut être refaite' USING ERRCODE = 'check_violation';
    END IF;
    IF v_session IS DISTINCT FROM NEW."sessionId" THEN
      RAISE EXCEPTION 'Une écriture d''une session archivée ne peut pas être refaite' USING ERRCODE = 'check_violation';
    END IF;
    IF v_member IS DISTINCT FROM NEW."memberDiscordId" THEN
      RAISE EXCEPTION 'La reprise doit viser le même membre' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF NEW."redoOfEntryId" IS NOT NULL THEN
    SELECT "status", "sessionId" INTO v_status, v_session FROM public."TreasuryEntry" WHERE "id" = NEW."redoOfEntryId";
    IF v_status IS DISTINCT FROM 'CANCELLED' THEN
      RAISE EXCEPTION 'Seule une écriture annulée peut être refaite' USING ERRCODE = 'check_violation';
    END IF;
    IF v_session IS DISTINCT FROM NEW."sessionId" THEN
      RAISE EXCEPTION 'Une écriture d''une session archivée ne peut pas être refaite' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "FinancialCorrection_session_check" BEFORE INSERT ON "FinancialCorrection" FOR EACH ROW EXECUTE FUNCTION "FinancialCorrection_check"();

-- Historique PERMANENT : jamais de modification ni de suppression, sauf pseudonymisation RGPD (identité et texte libre uniquement).
CREATE FUNCTION "FinancialCorrection_append_only"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  idcols text[] := ARRAY['memberDiscordId', 'byDiscordId', 'byName', 'reason'];
BEGIN
  IF TG_OP = 'UPDATE' AND current_user = 'robrun_privacy' THEN
    IF (to_jsonb(NEW) - idcols) IS DISTINCT FROM (to_jsonb(OLD) - idcols) THEN
      RAISE EXCEPTION 'Seule l''identité et le texte libre peuvent être pseudonymisés' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Une correction financière est définitive (jamais modifiée ni supprimée)' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER "FinancialCorrection_append_only" BEFORE UPDATE OR DELETE ON "FinancialCorrection" FOR EACH ROW EXECUTE FUNCTION "FinancialCorrection_append_only"();

-- RGPD : enveloppe supplémentaire autour de la fonction d'anonymisation (même méthode qu'aux phases 7 et 8.0).
GRANT SELECT, UPDATE ON TABLE "FinancialCorrection" TO robrun_privacy;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p80";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_pseudo text;
  v_label text;
  v_names text[] := ARRAY[]::text[];
  v_re text := NULL;
  v_nm text;
  v_u public."User"%ROWTYPE;
  v_n bigint;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_u FROM public."User" WHERE "discordId" = p_subject;
  IF FOUND THEN
    FOREACH v_nm IN ARRAY ARRAY[v_u."username", v_u."globalName", v_u."robPseudo"] LOOP
      IF v_nm IS NOT NULL AND char_length(btrim(v_nm)) >= 4 THEN
        v_names := v_names || regexp_replace(btrim(v_nm), '([^[:alnum:]_ ])', '\\\1', 'g');
      END IF;
    END LOOP;
    IF p_scrub AND cardinality(v_names) > 0 THEN v_re := array_to_string(v_names, '|'); END IF;
  END IF;

  v_res := public.robrun_privacy_anonymize_p80(p_subject, p_scrub);
  v_pseudo := v_res->>'pseudonym';
  v_label := 'Ancien membre #' || substr(v_pseudo, 6, 4);
  UPDATE public."FinancialCorrection" SET
    "memberDiscordId" = CASE WHEN "memberDiscordId" = p_subject THEN v_pseudo ELSE "memberDiscordId" END,
    "byName" = CASE WHEN "byDiscordId" = p_subject THEN v_label ELSE "byName" END,
    "byDiscordId" = CASE WHEN "byDiscordId" = p_subject THEN v_pseudo ELSE "byDiscordId" END,
    "reason" = CASE WHEN v_re IS NOT NULL THEN public.robrun_privacy_scrub("reason", v_re) ELSE "reason" END
  WHERE "memberDiscordId" = p_subject OR "byDiscordId" = p_subject OR (v_re IS NOT NULL AND "reason" ~* v_re);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('FinancialCorrection', v_n));
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p80"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p80"(text, boolean) FROM PUBLIC;

-- Droits explicites : jamais de DELETE ; le site (et le bot, qui écrit via Discord) ajoutent des lignes, rien d'autre.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."FinancialCorrection" FROM robrun_app;
    GRANT SELECT, INSERT ON TABLE public."FinancialCorrection" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."FinancialCorrection" FROM robrun_bot;
    GRANT SELECT ON TABLE public."FinancialCorrection" TO robrun_bot;
  END IF;
END $$;
