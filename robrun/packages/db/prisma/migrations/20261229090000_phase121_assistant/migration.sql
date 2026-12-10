-- Phase 12.1 : ZOBIUM INTELLIGENCE (assistant à règles). Additive : quatre tables, aucune table existante modifiée.
-- Les conversations sont PRIVÉES (un membre ne lit que les siennes, contrôlé par le service avec l'identifiant interne de la session).
-- Conservation : 90 jours après la dernière activité (purge opportuniste par le service), historique désactivable par le membre,
-- suppression à la demande, effacement avec la fiche du membre (chaîne robrun_privacy_anonymize ci-dessous).
CREATE TABLE "AssistantPreference" (
  "userId" TEXT NOT NULL,
  "saveHistory" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AssistantPreference_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "AssistantConversation" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "context" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssistantConversation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantConversation_title_len" CHECK (char_length("title") BETWEEN 1 AND 120)
);
CREATE INDEX "AssistantConversation_userId_updatedAt_idx" ON "AssistantConversation"("userId", "updatedAt");
CREATE INDEX "AssistantConversation_updatedAt_idx" ON "AssistantConversation"("updatedAt");

CREATE TABLE "AssistantMessage" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "answer" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssistantMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantMessage_role" CHECK ("role" IN ('USER','ASSISTANT')),
  CONSTRAINT "AssistantMessage_text_len" CHECK (char_length("text") <= 4000),
  CONSTRAINT "AssistantMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AssistantMessage_conversationId_createdAt_idx" ON "AssistantMessage"("conversationId", "createdAt");

CREATE TABLE "AssistantFeedback" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "question" TEXT NOT NULL,
  "answerTitle" TEXT NOT NULL,
  "answerText" TEXT NOT NULL,
  "slugs" TEXT[],
  "reason" TEXT NOT NULL,
  "comment" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "handledById" TEXT,
  "handledAt" TIMESTAMPTZ(3),
  CONSTRAINT "AssistantFeedback_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantFeedback_status" CHECK ("status" IN ('OPEN','HANDLED')),
  CONSTRAINT "AssistantFeedback_reason" CHECK ("reason" IN ('WRONG','OUTDATED','INCOMPLETE','OTHER')),
  CONSTRAINT "AssistantFeedback_len" CHECK (char_length("question") <= 400 AND char_length("answerText") <= 1500 AND char_length(coalesce("comment", '')) <= 500)
);
CREATE INDEX "AssistantFeedback_status_createdAt_idx" ON "AssistantFeedback"("status", "createdAt");
CREATE INDEX "AssistantFeedback_userId_idx" ON "AssistantFeedback"("userId");

-- Droits PostgreSQL explicites. Le bot n'y a AUCUN droit : son contexte de conversation reste en mémoire, jamais en base.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."AssistantPreference", public."AssistantConversation", public."AssistantMessage", public."AssistantFeedback" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AssistantPreference" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AssistantConversation", public."AssistantMessage", public."AssistantFeedback" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, DELETE ON TABLE public."AssistantPreference", public."AssistantConversation", public."AssistantMessage", public."AssistantFeedback" TO robrun_privacy;
    GRANT UPDATE ON TABLE public."AssistantFeedback" TO robrun_privacy;
  END IF;
END $$;

-- RGPD : l'effacement d'un membre supprime son historique, ses réglages et ses signalements.
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p12";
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
  v_res := public.robrun_privacy_anonymize_p12(p_subject, p_scrub);
  IF v_uid IS NOT NULL THEN
    DELETE FROM public."AssistantConversation" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."AssistantFeedback" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."AssistantPreference" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    -- Un signalement traité garde l'identifiant de l'éditeur : il est retiré s'il s'agissait du membre effacé.
    UPDATE public."AssistantFeedback" SET "handledById" = NULL WHERE "handledById" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('Assistant*', v_total));
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p12"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p12"(text, boolean) FROM PUBLIC;
