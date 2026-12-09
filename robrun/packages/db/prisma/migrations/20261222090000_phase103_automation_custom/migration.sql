-- Phase 10.3 — liberté de configuration des automatisations (additive : aucune configuration existante n'est modifiée).
ALTER TABLE "AutomationConfig"
  ADD COLUMN "title" TEXT,
  ADD COLUMN "body" TEXT,
  ADD COLUMN "color" INTEGER,
  ADD COLUMN "mentionRoleIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "delivery" TEXT NOT NULL DEFAULT 'full',
  ADD COLUMN "days" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "windowStart" TEXT,
  ADD COLUMN "windowEnd" TEXT;

ALTER TABLE "AutomationConfig"
  ADD CONSTRAINT "AutomationConfig_custom_check" CHECK (
    ("color" IS NULL OR ("color" >= 0 AND "color" <= 16777215))
    AND "delivery" IN ('full', 'anonymous')
    AND (("windowStart" IS NULL) = ("windowEnd" IS NULL))
    AND ("title" IS NULL OR char_length("title") <= 100)
    AND ("body" IS NULL OR char_length("body") <= 800)
    AND cardinality("mentionRoleIds") <= 5
  );

CREATE TABLE "AutomationWaiver" (
  "id" TEXT NOT NULL,
  "automationKey" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "delivery" TEXT NOT NULL,
  "configHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PROPOSED',
  "proposedBy" TEXT NOT NULL,
  "proposedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "confirmedBy" TEXT,
  "confirmedAt" TIMESTAMPTZ(3),
  "revokedBy" TEXT,
  "revokedAt" TIMESTAMPTZ(3),
  CONSTRAINT "AutomationWaiver_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AutomationWaiver_status_check" CHECK ("status" IN ('PROPOSED', 'ACTIVE', 'REVOKED')),
  CONSTRAINT "AutomationWaiver_delivery_check" CHECK ("delivery" IN ('full', 'anonymous')),
  -- Règle des deux administrateurs : la confirmation vient d'une personne distincte de celle qui a proposé (imposée ici, pas seulement par le site).
  CONSTRAINT "AutomationWaiver_two_person_check" CHECK (
    "status" <> 'ACTIVE' OR ("confirmedBy" IS NOT NULL AND "confirmedAt" IS NOT NULL AND "confirmedBy" <> "proposedBy")
  )
);
CREATE INDEX "AutomationWaiver_automationKey_status_idx" ON "AutomationWaiver"("automationKey", "status");
-- Une seule dérogation en cours (proposée ou active) par automatisation.
CREATE UNIQUE INDEX "AutomationWaiver_one_open" ON "AutomationWaiver"("automationKey") WHERE "status" IN ('PROPOSED', 'ACTIVE');

-- Droits explicites par rôle (comme les autres tables) : le site propose/confirme/révoque, le bot lit seulement.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AutomationWaiver" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AutomationWaiver" FROM robrun_bot;
    GRANT SELECT ON TABLE public."AutomationWaiver" TO robrun_bot;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, UPDATE ON TABLE public."AutomationWaiver" TO robrun_privacy;
  END IF;
END $$;

-- ------------------------------------------------------------------------------------------------------------------- RGPD
-- À l'effacement d'un membre : son identifiant comme auteur d'une dérogation est remplacé par un libellé neutre.
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p9";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_label text;
  v_n bigint;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  v_res := public.robrun_privacy_anonymize_p9(p_subject, p_scrub);
  v_label := 'Ancien membre #' || substr(v_res->>'pseudonym', 6, 4);
  UPDATE public."AutomationWaiver" SET
    "proposedBy" = CASE WHEN "proposedBy" = p_subject THEN v_label ELSE "proposedBy" END,
    "confirmedBy" = CASE WHEN "confirmedBy" = p_subject THEN v_label ELSE "confirmedBy" END,
    "revokedBy" = CASE WHEN "revokedBy" = p_subject THEN v_label ELSE "revokedBy" END
    WHERE "proposedBy" = p_subject OR "confirmedBy" = p_subject OR "revokedBy" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('AutomationWaiver', v_n));
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p9"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p9"(text, boolean) FROM PUBLIC;
