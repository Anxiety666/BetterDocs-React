-- Phase 12.5 : ZOBIUM ACADEMY (parcours pédagogiques, progression facultative, favoris, contributions) et ZOBIUM LIVE (journal des changements de connaissances).
-- Migration ADDITIVE : aucune table existante n'est modifiée. Aucun rôle Discord n'est lié à un parcours.

-- CreateTable
CREATE TABLE "AcademyModule" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "trackId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "objectives" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "body" TEXT NOT NULL DEFAULT '',
    "tips" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "checklist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "quiz" JSONB NOT NULL DEFAULT '[]',
    "readingSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minutes" INTEGER NOT NULL DEFAULT 5,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "origin" TEXT NOT NULL DEFAULT 'BUILTIN',
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AcademyModule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyProgress" (
    "userId" TEXT NOT NULL,
    "moduleSlug" TEXT NOT NULL,
    "completedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bestScore" INTEGER,
    "bestMax" INTEGER,

    CONSTRAINT "AcademyProgress_pkey" PRIMARY KEY ("userId","moduleSlug")
);

-- CreateTable
CREATE TABLE "AcademyFavorite" (
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyFavorite_pkey" PRIMARY KEY ("userId","kind","ref")
);

-- CreateTable
CREATE TABLE "AcademyContribution" (
    "id" TEXT NOT NULL,
    "authorId" TEXT,
    "kind" TEXT NOT NULL,
    "targetSlug" TEXT,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),

    CONSTRAINT "AcademyContribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeChange" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "entryKind" TEXT NOT NULL,
    "change" TEXT NOT NULL,
    "fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "before" JSONB NOT NULL DEFAULT '{}',
    "after" JSONB NOT NULL DEFAULT '{}',
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "detectedAt" TIMESTAMPTZ(3) NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMPTZ(3),
    "note" TEXT,

    CONSTRAINT "KnowledgeChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AcademyModule_slug_key" ON "AcademyModule"("slug");

-- CreateIndex
CREATE INDEX "AcademyModule_trackId_status_position_idx" ON "AcademyModule"("trackId", "status", "position");

-- CreateIndex
CREATE INDEX "AcademyProgress_moduleSlug_idx" ON "AcademyProgress"("moduleSlug");

-- CreateIndex
CREATE INDEX "AcademyContribution_status_createdAt_idx" ON "AcademyContribution"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AcademyContribution_authorId_idx" ON "AcademyContribution"("authorId");

-- CreateIndex
CREATE INDEX "KnowledgeChange_state_detectedAt_idx" ON "KnowledgeChange"("state", "detectedAt");

-- CreateIndex
CREATE INDEX "KnowledgeChange_slug_idx" ON "KnowledgeChange"("slug");

-- CreateIndex
CREATE INDEX "KnowledgeChange_runId_idx" ON "KnowledgeChange"("runId");

-- RenameForeignKey
ALTER TABLE "WipeDeparture" RENAME CONSTRAINT "WipeDeparture_event_fkey" TO "WipeDeparture_eventId_fkey";

-- Contraintes de valeurs (la base refuse une valeur hors liste).
ALTER TABLE "AcademyModule" ADD CONSTRAINT "AcademyModule_track" CHECK ("trackId" IN ('recrue','combattant','veteran','expert','commandement'));
ALTER TABLE "AcademyModule" ADD CONSTRAINT "AcademyModule_status" CHECK ("status" IN ('DRAFT','PUBLISHED','ARCHIVED'));
ALTER TABLE "AcademyModule" ADD CONSTRAINT "AcademyModule_origin" CHECK ("origin" IN ('BUILTIN','EDITED','STAFF'));
ALTER TABLE "AcademyModule" ADD CONSTRAINT "AcademyModule_slug" CHECK ("slug" ~ '^[a-z0-9][a-z0-9-]{0,80}$');
ALTER TABLE "AcademyFavorite" ADD CONSTRAINT "AcademyFavorite_kind" CHECK ("kind" IN ('MODULE','ENTRY'));
ALTER TABLE "AcademyContribution" ADD CONSTRAINT "AcademyContribution_kind" CHECK ("kind" IN ('TIP','CORRECTION','QUESTION'));
ALTER TABLE "AcademyContribution" ADD CONSTRAINT "AcademyContribution_status" CHECK ("status" IN ('PENDING','ACCEPTED','REJECTED'));
ALTER TABLE "AcademyContribution" ADD CONSTRAINT "AcademyContribution_text" CHECK (char_length("text") BETWEEN 10 AND 1000);
ALTER TABLE "KnowledgeChange" ADD CONSTRAINT "KnowledgeChange_change" CHECK ("change" IN ('NEW','UPDATED','MISSING'));
ALTER TABLE "KnowledgeChange" ADD CONSTRAINT "KnowledgeChange_state" CHECK ("state" IN ('PENDING','VALIDATED','REJECTED'));

-- Droits PostgreSQL explicites. Le bot n'a AUCUN droit sur ces tables (le site seul les écrit). Jamais de DELETE du contenu ni du journal.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."AcademyModule", public."AcademyProgress", public."AcademyFavorite", public."AcademyContribution", public."KnowledgeChange" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AcademyModule", public."AcademyContribution", public."KnowledgeChange" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AcademyProgress" TO robrun_app;
    GRANT SELECT, INSERT, DELETE ON TABLE public."AcademyFavorite" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AcademyModule", public."AcademyProgress", public."AcademyFavorite", public."AcademyContribution", public."KnowledgeChange" FROM robrun_bot;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, DELETE ON TABLE public."AcademyProgress", public."AcademyFavorite", public."AcademyContribution" TO robrun_privacy;
    GRANT UPDATE ON TABLE public."AcademyContribution", public."AcademyModule", public."KnowledgeChange" TO robrun_privacy;
  END IF;
END $$;

-- RGPD : l'effacement d'un membre supprime sa progression, ses favoris et ses contributions non acceptées ; une contribution acceptée est détachée de lui ;
-- son identifiant disparaît aussi des champs « modifié par » / « relu par ». (La fonction reste interne : appelée par la fonction d'effacement, même propriétaire.)
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p125";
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
  SELECT "id" INTO v_uid FROM public."User" WHERE "discordId" = p_subject;
  v_res := public.robrun_privacy_anonymize_p125(p_subject, p_scrub);
  IF v_uid IS NOT NULL THEN
    DELETE FROM public."AcademyProgress" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."AcademyFavorite" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM public."AcademyContribution" WHERE "authorId" = v_uid AND "status" <> 'ACCEPTED';
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."AcademyContribution" SET "authorId" = NULL WHERE "authorId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    UPDATE public."AcademyContribution" SET "reviewedById" = NULL WHERE "reviewedById" = v_uid;
    UPDATE public."AcademyModule" SET "updatedById" = NULL WHERE "updatedById" = v_uid;
    UPDATE public."KnowledgeChange" SET "reviewedById" = NULL WHERE "reviewedById" = v_uid;
  END IF;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('Academy*', v_total));
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p125"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p125"(text, boolean) FROM PUBLIC;
