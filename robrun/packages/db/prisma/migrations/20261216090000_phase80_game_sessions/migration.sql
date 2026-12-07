-- Phase 8.0 — sessions de jeu et Wipe. Migration ADDITIVE : aucune colonne existante n'est modifiée ni supprimée, aucun montant ni solde
-- n'est touché ; seules les écritures financières existantes reçoivent une référence vers la PREMIÈRE session (active).

-- CreateEnum
CREATE TYPE "GameSessionStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "WipeRequestStatus" AS ENUM ('PENDING', 'EXECUTED', 'CANCELLED', 'REFUSED', 'EXPIRED');

-- CreateTable
CREATE TABLE "GameSession" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "serverName" TEXT NOT NULL,
    "serverId" TEXT,
    "status" "GameSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "createdById" TEXT,
    "createdByName" TEXT,
    "endedById" TEXT,
    "endedByName" TEXT,
    "summary" JSONB,
    "wipeRequestId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WipeRequest" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "newName" TEXT NOT NULL,
    "newServerName" TEXT NOT NULL,
    "newServerId" TEXT,
    "status" "WipeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "preview" JSONB NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "requestedByName" TEXT NOT NULL,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "resolvedById" TEXT,
    "resolvedByName" TEXT,
    "resolvedAt" TIMESTAMPTZ(3),
    "resolutionNote" TEXT,
    "newSessionId" TEXT,

    CONSTRAINT "WipeRequest_pkey" PRIMARY KEY ("id")
);

-- AlterTable : référence de session sur les écritures financières (nullable côté schéma ; posée par la base, voir plus bas)
ALTER TABLE "Contribution" ADD COLUMN "sessionId" TEXT;
ALTER TABLE "TreasuryEntry" ADD COLUMN "sessionId" TEXT;
ALTER TABLE "TreasuryInitialization" ADD COLUMN "sessionId" TEXT;
ALTER TABLE "TreasuryReconciliation" ADD COLUMN "sessionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "GameSession_number_key" ON "GameSession"("number");
CREATE UNIQUE INDEX "GameSession_wipeRequestId_key" ON "GameSession"("wipeRequestId");
CREATE INDEX "GameSession_status_idx" ON "GameSession"("status");
CREATE UNIQUE INDEX "WipeRequest_newSessionId_key" ON "WipeRequest"("newSessionId");
CREATE INDEX "WipeRequest_status_expiresAt_idx" ON "WipeRequest"("status", "expiresAt");
CREATE INDEX "WipeRequest_sessionId_idx" ON "WipeRequest"("sessionId");
CREATE INDEX "Contribution_sessionId_status_kind_idx" ON "Contribution"("sessionId", "status", "kind");
CREATE INDEX "TreasuryEntry_sessionId_status_idx" ON "TreasuryEntry"("sessionId", "status");
CREATE INDEX "TreasuryInitialization_sessionId_createdAt_idx" ON "TreasuryInitialization"("sessionId", "createdAt");
CREATE INDEX "TreasuryReconciliation_sessionId_createdAt_idx" ON "TreasuryReconciliation"("sessionId", "createdAt");

-- Une seule session ACTIVE à la fois ; une seule demande de Wipe en attente à la fois (protection contre les Wipes simultanés).
CREATE UNIQUE INDEX "GameSession_one_active" ON "GameSession" ((true)) WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "WipeRequest_one_pending" ON "WipeRequest" ((true)) WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "WipeRequest" ADD CONSTRAINT "WipeRequest_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TreasuryInitialization" ADD CONSTRAINT "TreasuryInitialization_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TreasuryReconciliation" ADD CONSTRAINT "TreasuryReconciliation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Garde-fous de format.
ALTER TABLE "GameSession" ADD CONSTRAINT "GameSession_text_length" CHECK (char_length("name") BETWEEN 1 AND 80 AND char_length("serverName") BETWEEN 1 AND 80 AND ("serverId" IS NULL OR char_length("serverId") <= 80));
ALTER TABLE "GameSession" ADD CONSTRAINT "GameSession_dates" CHECK (("status" = 'ACTIVE' AND "endedAt" IS NULL) OR ("status" = 'ARCHIVED' AND "endedAt" IS NOT NULL AND "endedAt" >= "startedAt"));
ALTER TABLE "WipeRequest" ADD CONSTRAINT "WipeRequest_text_length" CHECK (char_length("reason") BETWEEN 10 AND 500 AND char_length("newName") BETWEEN 1 AND 80 AND char_length("newServerName") BETWEEN 1 AND 80 AND ("newServerId" IS NULL OR char_length("newServerId") <= 80));

-- 1. PREMIÈRE SESSION : rattache toutes les données financières existantes, sans modifier un montant ni un solde.
INSERT INTO "GameSession" ("id", "number", "name", "serverName", "status", "startedAt", "createdByName")
SELECT 'session-initiale', 1, 'Session 1', 'Serveur actuel', 'ACTIVE',
       COALESCE(LEAST(
         (SELECT min("recordedAt") FROM "Contribution"),
         (SELECT min("recordedAt") FROM "TreasuryEntry"),
         (SELECT min("createdAt") FROM "TreasuryInitialization")), now()),
       'Migration phase 8';

-- Rattachement : les déclencheurs d'immuabilité sont suspendus UNIQUEMENT pour cette opération (propriétaire de la base, dans la
-- transaction de la migration) ; seule la colonne `sessionId` est écrite.
ALTER TABLE "Contribution" DISABLE TRIGGER USER;
UPDATE "Contribution" SET "sessionId" = 'session-initiale' WHERE "sessionId" IS NULL;
ALTER TABLE "Contribution" ENABLE TRIGGER USER;
ALTER TABLE "TreasuryEntry" DISABLE TRIGGER USER;
UPDATE "TreasuryEntry" SET "sessionId" = 'session-initiale' WHERE "sessionId" IS NULL;
ALTER TABLE "TreasuryEntry" ENABLE TRIGGER USER;
ALTER TABLE "TreasuryInitialization" DISABLE TRIGGER USER;
UPDATE "TreasuryInitialization" SET "sessionId" = 'session-initiale' WHERE "sessionId" IS NULL;
ALTER TABLE "TreasuryInitialization" ENABLE TRIGGER USER;
ALTER TABLE "TreasuryReconciliation" DISABLE TRIGGER USER;
UPDATE "TreasuryReconciliation" SET "sessionId" = 'session-initiale' WHERE "sessionId" IS NULL;
ALTER TABLE "TreasuryReconciliation" ENABLE TRIGGER USER;

-- 2. VERROU DE SESSION. Toute écriture financière prend un verrou PARTAGÉ sur la ligne de la session active ; le Wipe prend le verrou
--    EXCLUSIF : il attend les écritures en cours et les écritures suivantes voient la nouvelle session. SECURITY DEFINER : le verrou
--    ne demande donc aucun droit UPDATE aux rôles applicatifs sur `GameSession`.
CREATE FUNCTION "robrun_session_lock_active"(p_session text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS
$$ SELECT coalesce((SELECT "status" = 'ACTIVE' FROM public."GameSession" WHERE "id" = p_session FOR SHARE), false) $$;
REVOKE ALL ON FUNCTION "robrun_session_lock_active"(text) FROM PUBLIC;

CREATE FUNCTION "robrun_session_assign"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_active text;
  i int := 0;
BEGIN
  LOOP
    SELECT "id" INTO v_active FROM public."GameSession" WHERE "status" = 'ACTIVE' FOR SHARE;
    EXIT WHEN v_active IS NOT NULL OR i >= 2;
    i := i + 1; -- un Wipe vient de se terminer : la requête suivante voit la nouvelle session
  END LOOP;
  IF v_active IS NULL THEN
    RAISE EXCEPTION 'session_inactive' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."sessionId" IS NULL THEN
    NEW."sessionId" := v_active;
  ELSIF NEW."sessionId" <> v_active THEN
    RAISE EXCEPTION 'session_archived' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION "robrun_session_assign"() FROM PUBLIC;

CREATE TRIGGER "Contribution_session_assign" BEFORE INSERT ON "Contribution" FOR EACH ROW EXECUTE FUNCTION "robrun_session_assign"();
CREATE TRIGGER "TreasuryEntry_session_assign" BEFORE INSERT ON "TreasuryEntry" FOR EACH ROW EXECUTE FUNCTION "robrun_session_assign"();
CREATE TRIGGER "TreasuryInitialization_session_assign" BEFORE INSERT ON "TreasuryInitialization" FOR EACH ROW EXECUTE FUNCTION "robrun_session_assign"();
CREATE TRIGGER "TreasuryReconciliation_session_assign" BEFORE INSERT ON "TreasuryReconciliation" FOR EACH ROW EXECUTE FUNCTION "robrun_session_assign"();

-- 3. ARCHIVES EN LECTURE SEULE : la session d'une écriture est immuable et seule la session ACTIVE accepte des révisions (corrections,
--    annulations). Seul le rôle RGPD (identité/texte libre, voir les déclencheurs existants) échappe à ce contrôle.
CREATE FUNCTION "robrun_session_guard"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user = 'robrun_privacy' THEN
    RETURN NEW;
  END IF;
  IF NEW."sessionId" IS DISTINCT FROM OLD."sessionId" THEN
    RAISE EXCEPTION 'La session d''une écriture financière est immuable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT public."robrun_session_lock_active"(OLD."sessionId") THEN
    RAISE EXCEPTION 'session_archived' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Contribution_session_guard" BEFORE UPDATE ON "Contribution" FOR EACH ROW EXECUTE FUNCTION "robrun_session_guard"();
CREATE TRIGGER "TreasuryEntry_session_guard" BEFORE UPDATE ON "TreasuryEntry" FOR EACH ROW EXECUTE FUNCTION "robrun_session_guard"();

-- Les révisions (corrections/annulations) suivent la session de la ligne : refusées si elle est archivée.
CREATE FUNCTION "robrun_revision_session_guard"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_session text;
BEGIN
  IF TG_TABLE_NAME = 'ContributionRevision' THEN
    SELECT "sessionId" INTO v_session FROM public."Contribution" WHERE "id" = NEW."contributionId";
  ELSE
    SELECT "sessionId" INTO v_session FROM public."TreasuryEntry" WHERE "id" = NEW."entryId";
  END IF;
  IF v_session IS NOT NULL AND NOT public."robrun_session_lock_active"(v_session) THEN
    RAISE EXCEPTION 'session_archived' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ContributionRevision_session_guard" BEFORE INSERT ON "ContributionRevision" FOR EACH ROW EXECUTE FUNCTION "robrun_revision_session_guard"();
CREATE TRIGGER "TreasuryEntryRevision_session_guard" BEFORE INSERT ON "TreasuryEntryRevision" FOR EACH ROW EXECUTE FUNCTION "robrun_revision_session_guard"();

-- 4. Sessions : jamais supprimées ; une archive est figée ; la session active ne change que de métadonnées (nom, serveur) ou passe à
--    ARCHIVED avec une demande de Wipe EXÉCUTÉE par un administrateur DIFFÉRENT de celui qui l'a proposée (règle des deux personnes
--    portée par la base). Le rôle RGPD ne peut réécrire que les colonnes d'identité des auteurs.
CREATE FUNCTION "GameSession_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  idcols text[] := ARRAY['createdById', 'createdByName', 'endedById', 'endedByName'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une session de jeu n''est jamais supprimée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF current_user = 'robrun_privacy' THEN
    IF (to_jsonb(NEW) - idcols) IS DISTINCT FROM (to_jsonb(OLD) - idcols) THEN
      RAISE EXCEPTION 'Seule l''identité des auteurs peut être pseudonymisée' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."status" = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Une session archivée est en lecture seule' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."number" IS DISTINCT FROM OLD."number" OR NEW."startedAt" IS DISTINCT FROM OLD."startedAt"
     OR NEW."createdById" IS DISTINCT FROM OLD."createdById" OR NEW."createdByName" IS DISTINCT FROM OLD."createdByName"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'Origine d''une session immuable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."status" = 'ARCHIVED' THEN
    IF NOT EXISTS (SELECT 1 FROM public."WipeRequest" w
                   WHERE w."id" = NEW."wipeRequestId" AND w."sessionId" = OLD."id" AND w."status" = 'EXECUTED'
                     AND w."resolvedById" IS NOT NULL AND w."resolvedById" <> w."requestedById") THEN
      RAISE EXCEPTION 'Une session ne se clôture que par un Wipe validé par un second administrateur' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF NEW."endedAt" IS NOT NULL OR NEW."summary" IS NOT NULL OR NEW."wipeRequestId" IS NOT NULL THEN
    RAISE EXCEPTION 'Clôture interdite hors Wipe' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "GameSession_guard" BEFORE UPDATE OR DELETE ON "GameSession" FOR EACH ROW EXECUTE FUNCTION "GameSession_guard"();

CREATE FUNCTION "WipeRequest_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  idcols text[] := ARRAY['requestedById', 'requestedByName', 'resolvedById', 'resolvedByName'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une demande de Wipe n''est jamais supprimée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF current_user = 'robrun_privacy' THEN
    IF (to_jsonb(NEW) - idcols) IS DISTINCT FROM (to_jsonb(OLD) - idcols) THEN
      RAISE EXCEPTION 'Seule l''identité des auteurs peut être pseudonymisée' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."sessionId" IS DISTINCT FROM OLD."sessionId" OR NEW."reason" IS DISTINCT FROM OLD."reason"
     OR NEW."newName" IS DISTINCT FROM OLD."newName" OR NEW."newServerName" IS DISTINCT FROM OLD."newServerName"
     OR NEW."newServerId" IS DISTINCT FROM OLD."newServerId" OR NEW."preview" IS DISTINCT FROM OLD."preview"
     OR NEW."fingerprint" IS DISTINCT FROM OLD."fingerprint" OR NEW."requestedById" IS DISTINCT FROM OLD."requestedById"
     OR NEW."requestedByName" IS DISTINCT FROM OLD."requestedByName" OR NEW."requestedAt" IS DISTINCT FROM OLD."requestedAt"
     OR NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt" THEN
    RAISE EXCEPTION 'Les termes d''une demande de Wipe sont immuables' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" = 'PENDING' THEN
    IF NEW."status" = 'PENDING' THEN
      RAISE EXCEPTION 'Une demande en attente ne se modifie pas' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW."resolvedById" IS NULL OR NEW."resolvedAt" IS NULL THEN
      RAISE EXCEPTION 'Résolution sans auteur ni date' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW."status" = 'EXECUTED' AND NEW."resolvedById" = NEW."requestedById" THEN
      RAISE EXCEPTION 'Le Wipe doit être validé par un second administrateur principal' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  -- Déjà résolue : seule la référence de la nouvelle session peut être posée, une fois, sur une demande exécutée.
  IF OLD."status" = 'EXECUTED' AND OLD."newSessionId" IS NULL AND NEW."newSessionId" IS NOT NULL
     AND (to_jsonb(NEW) - 'newSessionId') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'newSessionId') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Une demande de Wipe résolue est figée' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER "WipeRequest_guard" BEFORE UPDATE OR DELETE ON "WipeRequest" FOR EACH ROW EXECUTE FUNCTION "WipeRequest_guard"();

-- 5. RGPD : l'identité des auteurs est pseudonymisée avec le reste (enveloppe de la fonction existante, comme à la phase 7).
GRANT SELECT, UPDATE ON TABLE "GameSession", "WipeRequest" TO robrun_privacy;

ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p7";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_pseudo text;
  v_label text;
  v_n bigint;
BEGIN
  v_res := public.robrun_privacy_anonymize_p7(p_subject, p_scrub);
  v_pseudo := v_res->>'pseudonym';
  v_label := 'Ancien membre #' || substr(v_pseudo, 6, 4);
  UPDATE public."GameSession" SET
    "createdById" = CASE WHEN "createdById" = p_subject THEN v_pseudo ELSE "createdById" END,
    "createdByName" = CASE WHEN "createdById" = p_subject THEN v_label ELSE "createdByName" END,
    "endedById" = CASE WHEN "endedById" = p_subject THEN v_pseudo ELSE "endedById" END,
    "endedByName" = CASE WHEN "endedById" = p_subject THEN v_label ELSE "endedByName" END
  WHERE "createdById" = p_subject OR "endedById" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('GameSession', v_n));
  UPDATE public."WipeRequest" SET
    "requestedById" = CASE WHEN "requestedById" = p_subject THEN v_pseudo ELSE "requestedById" END,
    "requestedByName" = CASE WHEN "requestedById" = p_subject THEN v_label ELSE "requestedByName" END,
    "resolvedById" = CASE WHEN "resolvedById" = p_subject THEN v_pseudo ELSE "resolvedById" END,
    "resolvedByName" = CASE WHEN "resolvedById" = p_subject THEN v_label ELSE "resolvedByName" END
  WHERE "requestedById" = p_subject OR "resolvedById" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('WipeRequest', v_n));
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p7"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p7"(text, boolean) FROM PUBLIC;

-- 6. PRIVILÈGES EXPLICITES : jamais de DELETE ; le site peut créer/archiver les sessions et les demandes (les déclencheurs ci-dessus
--    bornent ce qui est possible) ; le bot ne fait que lire.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."GameSession", public."WipeRequest" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."GameSession", public."WipeRequest" TO robrun_app;
    -- Les déclencheurs d'immuabilité (exécutés avec les droits de l'appelant) appellent ce verrou de lecture partagée.
    GRANT EXECUTE ON FUNCTION public."robrun_session_lock_active"(text) TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."GameSession", public."WipeRequest" FROM robrun_bot;
    GRANT SELECT ON TABLE public."GameSession", public."WipeRequest" TO robrun_bot;
    GRANT EXECUTE ON FUNCTION public."robrun_session_lock_active"(text) TO robrun_bot;
  END IF;
END $$;
