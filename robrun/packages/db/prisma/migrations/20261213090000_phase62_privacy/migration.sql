-- CreateEnum
CREATE TYPE "PrivacyRequestType" AS ENUM ('ACCESS', 'RECTIFICATION', 'ERASURE', 'RESTRICTION', 'OBJECTION', 'PORTABILITY');

-- CreateEnum
CREATE TYPE "PrivacyRequestStatus" AS ENUM ('RECEIVED', 'IN_PROGRESS', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "leftGuildAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "PrivacyRequest" (
    "id" TEXT NOT NULL,
    "subjectDiscordId" TEXT NOT NULL,
    "type" "PrivacyRequestType" NOT NULL,
    "status" "PrivacyRequestStatus" NOT NULL DEFAULT 'RECEIVED',
    "message" TEXT,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "executeAfter" TIMESTAMPTZ(3),
    "acknowledgedAt" TIMESTAMPTZ(3),
    "resolvedAt" TIMESTAMPTZ(3),
    "resolutionNote" TEXT,
    "handledBy" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "PrivacyRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrivacyRequestApproval" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "approverDiscordId" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "justification" TEXT,

    CONSTRAINT "PrivacyRequestApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrivacyLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "requestId" TEXT,
    "actor" TEXT,
    "details" JSONB,

    CONSTRAINT "PrivacyLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrivacySettings" (
    "id" TEXT NOT NULL DEFAULT 'privacy',
    "ipRetentionDays" INTEGER NOT NULL DEFAULT 180,
    "authRetentionDays" INTEGER NOT NULL DEFAULT 365,
    "auditRetentionDays" INTEGER NOT NULL DEFAULT 365,
    "announcementRetentionDays" INTEGER NOT NULL DEFAULT 730,
    "formerMemberRetentionDays" INTEGER NOT NULL DEFAULT 90,
    "coolingOffDays" INTEGER NOT NULL DEFAULT 14,
    "purgeIpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "purgeAuthEnabled" BOOLEAN NOT NULL DEFAULT false,
    "purgeAuditEnabled" BOOLEAN NOT NULL DEFAULT false,
    "purgeAnnouncementsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "anonymizeFormerEnabled" BOOLEAN NOT NULL DEFAULT false,
    "auditExtensionReason" TEXT,
    "pendingChange" JSONB,
    "pendingBy" TEXT,
    "pendingAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrivacySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrivacyExclusion" (
    "discordId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestId" TEXT,

    CONSTRAINT "PrivacyExclusion_pkey" PRIMARY KEY ("discordId")
);

-- CreateIndex
CREATE INDEX "PrivacyRequest_status_dueAt_idx" ON "PrivacyRequest"("status", "dueAt");

-- CreateIndex
CREATE INDEX "PrivacyRequest_subjectDiscordId_receivedAt_idx" ON "PrivacyRequest"("subjectDiscordId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PrivacyRequestApproval_requestId_approverDiscordId_key" ON "PrivacyRequestApproval"("requestId", "approverDiscordId");

-- CreateIndex
CREATE INDEX "PrivacyLog_at_idx" ON "PrivacyLog"("at");

-- AddForeignKey
ALTER TABLE "PrivacyRequestApproval" ADD CONSTRAINT "PrivacyRequestApproval_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PrivacyRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- =====================================================================================================================
-- Phase 6.2 — protection des données personnelles. MIGRATION ADDITIVE : aucune donnée existante n'est modifiée ni supprimée.
-- Les purges sont DÉSACTIVÉES par défaut ; l'anonymisation ne s'exécute que par les fonctions ci-dessous.
--
-- Modèle de sécurité :
--  * rôle dédié NOLOGIN `robrun_privacy` : propriétaire des fonctions SECURITY DEFINER ; seul rôle autorisé par les déclencheurs
--    d'immuabilité à modifier l'IDENTITÉ et le TEXTE LIBRE (jamais un montant, une date, un statut, une version ni une clé) ;
--  * le rôle applicatif n'a aucun droit direct nouveau : il peut seulement EXÉCUTER `robrun_privacy_erase_member` (qui exige une
--    demande d'effacement approuvée, délai de rétractation écoulé, deux validations distinctes) et `robrun_privacy_purge` (qui
--    n'agit que si le réglage de conservation correspondant est activé, avec les durées lues EN BASE) ;
--  * fonctions : `SET search_path` figé, objets qualifiés, aucun SQL dynamique, EXECUTE retiré à PUBLIC.
-- =====================================================================================================================

-- 1. Rôle dédié (NOLOGIN, sans privilège) et droits strictement nécessaires.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    CREATE ROLE robrun_privacy NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  BEGIN
    EXECUTE 'GRANT robrun_privacy TO CURRENT_USER';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- superutilisateur : déjà autorisé à changer de propriétaire
  END;
END $$;

GRANT USAGE ON SCHEMA public TO robrun_privacy;
GRANT SELECT, UPDATE ON TABLE "Contribution", "ContributionRevision", "TreasuryEntry", "TreasuryEntryRevision",
  "TreasuryInitialization", "TreasuryReconciliation", "TreasuryCategory", "AnnouncementDiscord", "SiteSettings",
  "DiscordCommandSetting", "PermissionTemplate", "AnnouncementDiscordSettings", "PrivacyRequest", "PrivacyRequestApproval" TO robrun_privacy;
GRANT SELECT, UPDATE, DELETE ON TABLE "Announcement" TO robrun_privacy;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "AuditLog" TO robrun_privacy;
GRANT SELECT, INSERT, DELETE ON TABLE "User" TO robrun_privacy;
GRANT SELECT, DELETE ON TABLE "Session", "DiscordPendingAction", "DiscordTreasuryPending", "RateLimitBucket" TO robrun_privacy;
GRANT SELECT, INSERT, UPDATE ON TABLE "PrivacyLog" TO robrun_privacy;
GRANT SELECT ON TABLE "PrivacySettings" TO robrun_privacy;
GRANT SELECT, INSERT ON TABLE "PrivacyExclusion" TO robrun_privacy;
-- Le propriétaire d'une fonction doit pouvoir « posséder » dans le schéma le temps du transfert (retiré plus bas).
GRANT CREATE ON SCHEMA public TO robrun_privacy;

-- 2. Contraintes et réglages par défaut (purges désactivées).
ALTER TABLE "PrivacySettings" ADD CONSTRAINT "PrivacySettings_single" CHECK ("id" = 'privacy');
ALTER TABLE "PrivacySettings" ADD CONSTRAINT "PrivacySettings_ranges" CHECK (
  "ipRetentionDays" BETWEEN 30 AND 3650 AND "authRetentionDays" BETWEEN 90 AND 3650 AND "auditRetentionDays" BETWEEN 90 AND 3650
  AND "announcementRetentionDays" BETWEEN 30 AND 3650 AND "formerMemberRetentionDays" BETWEEN 30 AND 3650 AND "coolingOffDays" BETWEEN 0 AND 28);
ALTER TABLE "PrivacySettings" ADD CONSTRAINT "PrivacySettings_audit_extension" CHECK (
  "auditRetentionDays" <= 365 OR char_length(btrim(coalesce("auditExtensionReason", ''))) >= 10);
ALTER TABLE "PrivacyRequest" ADD CONSTRAINT "PrivacyRequest_message_length" CHECK ("message" IS NULL OR char_length("message") <= 1000);
ALTER TABLE "PrivacyRequest" ADD CONSTRAINT "PrivacyRequest_note_length" CHECK ("resolutionNote" IS NULL OR char_length("resolutionNote") <= 1000);
ALTER TABLE "PrivacyRequest" ADD CONSTRAINT "PrivacyRequest_erasure_delay" CHECK ("type" <> 'ERASURE' OR "executeAfter" IS NOT NULL);
INSERT INTO "PrivacySettings" ("id") VALUES ('privacy') ON CONFLICT DO NOTHING;

-- 3. Fonctions utilitaires pures.
CREATE FUNCTION "robrun_privacy_ok_id"(old_v text, new_v text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS
$$ SELECT new_v IS NOT DISTINCT FROM old_v OR new_v ~ '^anon_[0-9a-f]{32}$' $$;

CREATE FUNCTION "robrun_privacy_ok_name"(old_v text, new_v text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS
$$ SELECT new_v IS NOT DISTINCT FROM old_v OR new_v ~ '^Ancien membre #[0-9a-f]{4}$' $$;

CREATE FUNCTION "robrun_privacy_scrub"(t text, re text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS
$$ SELECT CASE WHEN t IS NULL OR re IS NULL OR re = '' THEN t ELSE regexp_replace(t, re, '[membre effacé]', 'gi') END $$;

-- 4. Déclencheurs d'immuabilité : INCHANGÉS pour tout rôle sauf `robrun_privacy`, qui ne peut modifier que l'identité (identifiants
--    remplacés par un pseudonyme aléatoire, noms remplacés par « Ancien membre #xxxx ») et le texte libre. Tout le reste de la
--    ligne (montants, dates, nature, statut, version, clé d'idempotence) doit rester strictement identique (comparaison JSON).

CREATE OR REPLACE FUNCTION robrun_contribution_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une contribution n''est jamais supprimée (annulez-la avec un motif)' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF current_user = 'robrun_privacy' THEN
    IF (to_jsonb(NEW) - ARRAY['memberDiscordId','recordedByDiscordId','recordedByName','lastModifiedBy','comment'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['memberDiscordId','recordedByDiscordId','recordedByName','lastModifiedBy','comment'])
       OR NOT public.robrun_privacy_ok_id(OLD."memberDiscordId", NEW."memberDiscordId")
       OR NOT public.robrun_privacy_ok_id(OLD."recordedByDiscordId", NEW."recordedByDiscordId")
       OR NOT public.robrun_privacy_ok_name(OLD."recordedByName", NEW."recordedByName") THEN
      RAISE EXCEPTION 'Anonymisation : seul l''identité et le texte libre peuvent changer' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."memberDiscordId" IS DISTINCT FROM OLD."memberDiscordId"
     OR NEW."kind" IS DISTINCT FROM OLD."kind"
     OR NEW."originalAmount" IS DISTINCT FROM OLD."originalAmount"
     OR NEW."idempotencyKey" IS DISTINCT FROM OLD."idempotencyKey"
     OR NEW."recordedByDiscordId" IS DISTINCT FROM OLD."recordedByDiscordId"
     OR NEW."recordedByName" IS DISTINCT FROM OLD."recordedByName"
     OR NEW."recordedAt" IS DISTINCT FROM OLD."recordedAt" THEN
    RAISE EXCEPTION 'Les champs d''origine d''une contribution sont immuables' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" = 'CANCELLED' THEN
    RAISE EXCEPTION 'Une contribution annulée n''est plus modifiable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."version" <> OLD."version" + 1
     OR NOT EXISTS (SELECT 1 FROM "ContributionRevision" r WHERE r."contributionId" = NEW."id" AND r."version" = NEW."version") THEN
    RAISE EXCEPTION 'Toute modification d''une contribution exige une révision tracée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION robrun_contribution_revision_immutable() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND current_user = 'robrun_privacy' THEN
    IF (to_jsonb(NEW) - ARRAY['byDiscordId','byName','previousComment','newComment','reason'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['byDiscordId','byName','previousComment','newComment','reason'])
       OR NOT public.robrun_privacy_ok_id(OLD."byDiscordId", NEW."byDiscordId")
       OR NOT public.robrun_privacy_ok_name(OLD."byName", NEW."byName") THEN
      RAISE EXCEPTION 'Anonymisation : seul l''identité et le texte libre peuvent changer' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'L''historique des révisions est en ajout seul (% interdit)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION robrun_treasury_entry_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une opération de trésorerie n''est jamais supprimée (annulez-la avec un motif)' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF current_user = 'robrun_privacy' THEN
    IF (to_jsonb(NEW) - ARRAY['recordedByDiscordId','recordedByName','lastModifiedBy','comment'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['recordedByDiscordId','recordedByName','lastModifiedBy','comment'])
       OR NOT public.robrun_privacy_ok_id(OLD."recordedByDiscordId", NEW."recordedByDiscordId")
       OR NOT public.robrun_privacy_ok_name(OLD."recordedByName", NEW."recordedByName") THEN
      RAISE EXCEPTION 'Anonymisation : seul l''identité et le texte libre peuvent changer' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."kind" = 'ADJUSTMENT' THEN
    RAISE EXCEPTION 'Une régularisation est immuable (compensez-la par une nouvelle régularisation)' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."kind" IS DISTINCT FROM OLD."kind"
     OR NEW."direction" IS DISTINCT FROM OLD."direction"
     OR NEW."originalAmount" IS DISTINCT FROM OLD."originalAmount"
     OR NEW."idempotencyKey" IS DISTINCT FROM OLD."idempotencyKey"
     OR NEW."recordedByDiscordId" IS DISTINCT FROM OLD."recordedByDiscordId"
     OR NEW."recordedByName" IS DISTINCT FROM OLD."recordedByName"
     OR NEW."recordedAt" IS DISTINCT FROM OLD."recordedAt"
     OR NEW."source" IS DISTINCT FROM OLD."source" THEN
    RAISE EXCEPTION 'Les champs d''origine d''une opération de trésorerie sont immuables' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" = 'CANCELLED' THEN
    RAISE EXCEPTION 'Une opération annulée n''est plus modifiable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."version" <> OLD."version" + 1
     OR NOT EXISTS (SELECT 1 FROM "TreasuryEntryRevision" r WHERE r."entryId" = NEW."id" AND r."version" = NEW."version") THEN
    RAISE EXCEPTION 'Toute modification d''une opération de trésorerie exige une révision tracée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION robrun_treasury_append_only() RETURNS trigger AS $$
DECLARE
  v_free text[];
  v_id_old text;
  v_id_new text;
  v_nm_old text;
  v_nm_new text;
BEGIN
  IF TG_OP = 'UPDATE' AND current_user = 'robrun_privacy' THEN
    IF TG_TABLE_NAME = 'TreasuryEntryRevision' THEN
      v_free := ARRAY['byDiscordId','byName','previousComment','newComment','reason'];
      v_id_old := OLD."byDiscordId"; v_id_new := NEW."byDiscordId"; v_nm_old := OLD."byName"; v_nm_new := NEW."byName";
    ELSIF TG_TABLE_NAME = 'TreasuryInitialization' THEN
      v_free := ARRAY['createdByDiscordId','createdByName','note'];
      v_id_old := OLD."createdByDiscordId"; v_id_new := NEW."createdByDiscordId"; v_nm_old := OLD."createdByName"; v_nm_new := NEW."createdByName";
    ELSIF TG_TABLE_NAME = 'TreasuryReconciliation' THEN
      v_free := ARRAY['createdByDiscordId','createdByName','note'];
      v_id_old := OLD."createdByDiscordId"; v_id_new := NEW."createdByDiscordId"; v_nm_old := OLD."createdByName"; v_nm_new := NEW."createdByName";
    ELSE
      RAISE EXCEPTION 'Table inattendue' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF (to_jsonb(NEW) - v_free) IS DISTINCT FROM (to_jsonb(OLD) - v_free)
       OR NOT public.robrun_privacy_ok_id(v_id_old, v_id_new) OR NOT public.robrun_privacy_ok_name(v_nm_old, v_nm_new) THEN
      RAISE EXCEPTION 'Anonymisation : seul l''identité et le texte libre peuvent changer' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Cet historique est en ajout seul (% interdit)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

-- Journal d'audit : ajout seul. Seul `robrun_privacy` peut (a) remplacer l'identité d'un acteur/cible par un pseudonyme et effacer l'IP,
-- (b) supprimer des lignes échues (purge à durée configurée, fonction dédiée). Rien d'autre n'est modifiable (comparaison JSON).
CREATE OR REPLACE FUNCTION robrun_audit_log_immutable() RETURNS trigger AS $$
BEGIN
  IF current_user = 'robrun_privacy' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    IF (to_jsonb(NEW) - ARRAY['actorDiscordId','actorName','targetId','ip'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['actorDiscordId','actorName','targetId','ip'])
       OR NOT public.robrun_privacy_ok_id(OLD."actorDiscordId", NEW."actorDiscordId")
       OR NOT public.robrun_privacy_ok_id(OLD."targetId", NEW."targetId")
       OR NOT public.robrun_privacy_ok_name(OLD."actorName", NEW."actorName")
       OR NEW."ip" IS NOT NULL AND NEW."ip" IS DISTINCT FROM OLD."ip" THEN
      RAISE EXCEPTION 'Anonymisation : seul l''identité et l''adresse IP peuvent changer' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Le journal d''audit est en ajout seul (% interdit)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

-- Historique des traitements et validations : ajout seul (l'identité d'un administrateur effacé peut être pseudonymisée).
CREATE FUNCTION robrun_privacy_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND current_user = 'robrun_privacy' THEN
    IF TG_TABLE_NAME = 'PrivacyLog' THEN
      IF (to_jsonb(NEW) - 'actor') IS DISTINCT FROM (to_jsonb(OLD) - 'actor') OR NOT public.robrun_privacy_ok_id(OLD."actor", NEW."actor") THEN
        RAISE EXCEPTION 'Historique des traitements : seul l''acteur peut être pseudonymisé' USING ERRCODE = 'insufficient_privilege';
      END IF;
    ELSE
      IF (to_jsonb(NEW) - 'approverDiscordId') IS DISTINCT FROM (to_jsonb(OLD) - 'approverDiscordId')
         OR NOT public.robrun_privacy_ok_id(OLD."approverDiscordId", NEW."approverDiscordId") THEN
        RAISE EXCEPTION 'Validations : seul l''identifiant peut être pseudonymisé' USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Cet historique est en ajout seul (% interdit)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "PrivacyLog_append_only" BEFORE UPDATE OR DELETE ON "PrivacyLog"
  FOR EACH ROW EXECUTE FUNCTION robrun_privacy_append_only();
CREATE TRIGGER "PrivacyRequestApproval_append_only" BEFORE UPDATE OR DELETE ON "PrivacyRequestApproval"
  FOR EACH ROW EXECUTE FUNCTION robrun_privacy_append_only();

-- Une validation d'effacement : demande d'effacement ouverte, validateur différent du demandeur.
CREATE FUNCTION robrun_privacy_approval_guard() RETURNS trigger AS $$
DECLARE r "PrivacyRequest"%ROWTYPE;
BEGIN
  SELECT * INTO r FROM "PrivacyRequest" WHERE "id" = NEW."requestId";
  IF NOT FOUND OR r."type" <> 'ERASURE' OR r."status" NOT IN ('RECEIVED', 'IN_PROGRESS', 'APPROVED') THEN
    RAISE EXCEPTION 'Validation impossible : demande d''effacement introuvable ou close' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."approverDiscordId" = r."subjectDiscordId" THEN
    RAISE EXCEPTION 'Un demandeur ne peut pas valider sa propre demande' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "User" u WHERE u."discordId" = NEW."approverDiscordId" AND u."inGuild") THEN
    RAISE EXCEPTION 'Le validateur doit être un membre connu du serveur' USING ERRCODE = 'check_violation';
  END IF;
  NEW."at" := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "PrivacyRequestApproval_guard" BEFORE INSERT ON "PrivacyRequestApproval"
  FOR EACH ROW EXECUTE FUNCTION robrun_privacy_approval_guard();

-- Machine à états d'une demande : champs d'origine immuables, états finaux définitifs, effacement « terminé » réservé à la fonction d'effacement.
CREATE FUNCTION robrun_privacy_request_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une demande RGPD n''est jamais supprimée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'RECEIVED' OR NEW."resolvedAt" IS NOT NULL OR NEW."version" <> 1 THEN
      RAISE EXCEPTION 'Une demande commence à l''état reçu' USING ERRCODE = 'check_violation';
    END IF;
    -- Dates imposées par la base (jamais fournies par l'application) : échéance légale de 30 jours, délai de rétractation configuré.
    NEW."receivedAt" := now();
    NEW."dueAt" := now() + interval '30 days';
    NEW."executeAfter" := CASE WHEN NEW."type" = 'ERASURE'
      THEN now() + make_interval(days => (SELECT "coolingOffDays" FROM "PrivacySettings" WHERE "id" = 'privacy')) END;
    RETURN NEW;
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."type" IS DISTINCT FROM OLD."type" OR NEW."receivedAt" IS DISTINCT FROM OLD."receivedAt"
     OR NEW."dueAt" IS DISTINCT FROM OLD."dueAt" OR NEW."executeAfter" IS DISTINCT FROM OLD."executeAfter" THEN
    RAISE EXCEPTION 'Les champs d''origine d''une demande sont immuables' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF current_user = 'robrun_privacy' THEN
    RETURN NEW; -- fonction d'effacement : pseudonymisation du demandeur, effacement du message, clôture
  END IF;
  IF NEW."subjectDiscordId" IS DISTINCT FROM OLD."subjectDiscordId" OR NEW."message" IS DISTINCT FROM OLD."message" THEN
    RAISE EXCEPTION 'Le demandeur et son message ne sont pas modifiables' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" IN ('COMPLETED', 'REJECTED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Une demande close n''est plus modifiable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    IF NEW."status" = 'COMPLETED' AND NEW."type" = 'ERASURE' THEN
      RAISE EXCEPTION 'Un effacement ne se termine que par la fonction d''effacement' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW."status" = 'APPROVED' AND (NEW."type" <> 'ERASURE'
       OR NOT (
         (SELECT count(DISTINCT a."approverDiscordId") FROM "PrivacyRequestApproval" a WHERE a."requestId" = NEW."id" AND a."approverDiscordId" <> NEW."subjectDiscordId") >= 2
         OR (now() >= NEW."receivedAt" + interval '20 days' AND EXISTS (
           SELECT 1 FROM "PrivacyRequestApproval" a WHERE a."requestId" = NEW."id" AND a."approverDiscordId" <> NEW."subjectDiscordId"
             AND char_length(btrim(coalesce(a."justification", ''))) >= 10)))) THEN
      RAISE EXCEPTION 'Approbation impossible sans validation' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW."status" = 'RECEIVED' OR (OLD."status" = 'APPROVED' AND NEW."status" NOT IN ('CANCELLED', 'REJECTED')) THEN
      RAISE EXCEPTION 'Transition d''état interdite' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "PrivacyRequest_guard" BEFORE INSERT OR UPDATE OR DELETE ON "PrivacyRequest"
  FOR EACH ROW EXECUTE FUNCTION robrun_privacy_request_guard();

-- Réglages : activer une purge ou raccourcir une durée exige une proposition en attente d'un AUTRE administrateur (deux personnes).
CREATE FUNCTION robrun_privacy_settings_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Les réglages de conservation ne sont pas supprimables' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (NEW."purgeIpEnabled" AND NOT OLD."purgeIpEnabled") OR (NEW."purgeAuthEnabled" AND NOT OLD."purgeAuthEnabled")
     OR (NEW."purgeAuditEnabled" AND NOT OLD."purgeAuditEnabled") OR (NEW."purgeAnnouncementsEnabled" AND NOT OLD."purgeAnnouncementsEnabled")
     OR (NEW."anonymizeFormerEnabled" AND NOT OLD."anonymizeFormerEnabled")
     OR NEW."ipRetentionDays" < OLD."ipRetentionDays" OR NEW."authRetentionDays" < OLD."authRetentionDays"
     OR NEW."auditRetentionDays" < OLD."auditRetentionDays" OR NEW."announcementRetentionDays" < OLD."announcementRetentionDays"
     OR NEW."formerMemberRetentionDays" < OLD."formerMemberRetentionDays" OR NEW."coolingOffDays" < OLD."coolingOffDays" THEN
    IF OLD."pendingChange" IS NULL OR OLD."pendingBy" IS NULL OR NEW."updatedBy" IS NULL OR NEW."updatedBy" = OLD."pendingBy"
       OR NEW."pendingChange" IS NOT NULL THEN
      RAISE EXCEPTION 'Activer une purge ou raccourcir une durée exige la confirmation d''un second administrateur' USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- Les deux personnes sont des membres connus, et ce qui est appliqué est EXACTEMENT ce qui avait été proposé.
    IF (SELECT count(*) FROM "User" u WHERE u."discordId" IN (OLD."pendingBy", NEW."updatedBy")) < 2 THEN
      RAISE EXCEPTION 'Proposant et confirmateur doivent être des membres connus' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT (OLD."pendingChange" @> jsonb_strip_nulls(jsonb_build_object(
      'purgeIpEnabled', CASE WHEN NEW."purgeIpEnabled" IS DISTINCT FROM OLD."purgeIpEnabled" THEN to_jsonb(NEW."purgeIpEnabled") END,
      'purgeAuthEnabled', CASE WHEN NEW."purgeAuthEnabled" IS DISTINCT FROM OLD."purgeAuthEnabled" THEN to_jsonb(NEW."purgeAuthEnabled") END,
      'purgeAuditEnabled', CASE WHEN NEW."purgeAuditEnabled" IS DISTINCT FROM OLD."purgeAuditEnabled" THEN to_jsonb(NEW."purgeAuditEnabled") END,
      'purgeAnnouncementsEnabled', CASE WHEN NEW."purgeAnnouncementsEnabled" IS DISTINCT FROM OLD."purgeAnnouncementsEnabled" THEN to_jsonb(NEW."purgeAnnouncementsEnabled") END,
      'anonymizeFormerEnabled', CASE WHEN NEW."anonymizeFormerEnabled" IS DISTINCT FROM OLD."anonymizeFormerEnabled" THEN to_jsonb(NEW."anonymizeFormerEnabled") END,
      'ipRetentionDays', CASE WHEN NEW."ipRetentionDays" IS DISTINCT FROM OLD."ipRetentionDays" THEN to_jsonb(NEW."ipRetentionDays") END,
      'authRetentionDays', CASE WHEN NEW."authRetentionDays" IS DISTINCT FROM OLD."authRetentionDays" THEN to_jsonb(NEW."authRetentionDays") END,
      'auditRetentionDays', CASE WHEN NEW."auditRetentionDays" IS DISTINCT FROM OLD."auditRetentionDays" THEN to_jsonb(NEW."auditRetentionDays") END,
      'announcementRetentionDays', CASE WHEN NEW."announcementRetentionDays" IS DISTINCT FROM OLD."announcementRetentionDays" THEN to_jsonb(NEW."announcementRetentionDays") END,
      'formerMemberRetentionDays', CASE WHEN NEW."formerMemberRetentionDays" IS DISTINCT FROM OLD."formerMemberRetentionDays" THEN to_jsonb(NEW."formerMemberRetentionDays") END,
      'coolingOffDays', CASE WHEN NEW."coolingOffDays" IS DISTINCT FROM OLD."coolingOffDays" THEN to_jsonb(NEW."coolingOffDays") END))) THEN
      RAISE EXCEPTION 'La confirmation ne correspond pas à la proposition' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "PrivacySettings_guard" BEFORE UPDATE OR DELETE ON "PrivacySettings"
  FOR EACH ROW EXECUTE FUNCTION robrun_privacy_settings_guard();

-- 5. Anonymisation d'un membre (fonction INTERNE : aucun droit d'exécution pour le rôle applicatif ; appelée seulement par
--    `robrun_privacy_erase_member` et `robrun_privacy_purge`). Une seule transaction ; montants, dates, nature, statuts, versions et
--    clés ne sont jamais touchés (les déclencheurs le garantissent même en cas d'erreur de code).
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_user public."User"%ROWTYPE;
  v_pseudo text := 'anon_' || replace(gen_random_uuid()::text, '-', '');
  v_label text;
  v_counts jsonb := '{}'::jsonb;
  v_n bigint;
  v_names text[] := ARRAY[]::text[];
  v_re text := NULL;
  v_nm text;
  v_uname text := NULL;
  v_has_member boolean;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  v_label := 'Ancien membre #' || substr(v_pseudo, 6, 4);
  SELECT * INTO v_user FROM public."User" WHERE "discordId" = p_subject;
  IF FOUND THEN
    v_uname := v_user."username";
    FOREACH v_nm IN ARRAY ARRAY[v_user."username", v_user."globalName", v_user."robPseudo"] LOOP
      IF v_nm IS NOT NULL AND char_length(btrim(v_nm)) >= 4 THEN
        v_names := v_names || regexp_replace(btrim(v_nm), '([^[:alnum:]_ ])', '\\\1', 'g');
      END IF;
    END LOOP;
    IF p_scrub AND cardinality(v_names) > 0 THEN
      v_re := array_to_string(v_names, '|');
    END IF;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public."Contribution" WHERE "memberDiscordId" = p_subject) INTO v_has_member;
  IF v_has_member THEN
    -- Ligne de remplacement : les contributions restent rattachées à une identité technique sans nom ni rôle.
    INSERT INTO public."User" ("id", "discordId", "username", "inGuild", "roleIds", "updatedAt")
    VALUES (v_pseudo, v_pseudo, v_label, false, ARRAY[]::text[], now());
  END IF;

  UPDATE public."Contribution" SET
    "memberDiscordId" = CASE WHEN "memberDiscordId" = p_subject THEN v_pseudo ELSE "memberDiscordId" END,
    "recordedByDiscordId" = CASE WHEN "recordedByDiscordId" = p_subject THEN v_pseudo ELSE "recordedByDiscordId" END,
    "recordedByName" = CASE WHEN "recordedByDiscordId" = p_subject THEN v_label ELSE "recordedByName" END,
    "lastModifiedBy" = CASE WHEN "lastModifiedBy" IS NOT NULL AND ("lastModifiedBy" = p_subject OR "lastModifiedBy" = v_uname
        OR EXISTS (SELECT 1 FROM public."ContributionRevision" r WHERE r."contributionId" = public."Contribution"."id"
                   AND r."version" = public."Contribution"."version" AND r."byDiscordId" = p_subject)) THEN v_label ELSE "lastModifiedBy" END,
    "comment" = CASE WHEN "memberDiscordId" = p_subject OR "recordedByDiscordId" = p_subject THEN NULL ELSE "comment" END
  WHERE "memberDiscordId" = p_subject OR "recordedByDiscordId" = p_subject OR "lastModifiedBy" = p_subject
     OR ("lastModifiedBy" IS NOT NULL AND "lastModifiedBy" = v_uname)
     OR EXISTS (SELECT 1 FROM public."ContributionRevision" r WHERE r."contributionId" = public."Contribution"."id"
                AND r."version" = public."Contribution"."version" AND r."byDiscordId" = p_subject);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('Contribution', v_n);

  UPDATE public."ContributionRevision" SET
    "byDiscordId" = CASE WHEN "byDiscordId" = p_subject THEN v_pseudo ELSE "byDiscordId" END,
    "byName" = CASE WHEN "byDiscordId" = p_subject THEN v_label ELSE "byName" END,
    "previousComment" = NULL, "newComment" = NULL, "reason" = '[motif effacé]'
  WHERE "byDiscordId" = p_subject
     OR "contributionId" IN (SELECT c."id" FROM public."Contribution" c WHERE c."memberDiscordId" = v_pseudo OR c."recordedByDiscordId" = v_pseudo);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('ContributionRevision', v_n);

  UPDATE public."TreasuryEntry" SET
    "recordedByDiscordId" = CASE WHEN "recordedByDiscordId" = p_subject THEN v_pseudo ELSE "recordedByDiscordId" END,
    "recordedByName" = CASE WHEN "recordedByDiscordId" = p_subject THEN v_label ELSE "recordedByName" END,
    "lastModifiedBy" = CASE WHEN "lastModifiedBy" IS NOT NULL AND ("lastModifiedBy" = p_subject OR "lastModifiedBy" = v_uname
        OR EXISTS (SELECT 1 FROM public."TreasuryEntryRevision" r WHERE r."entryId" = public."TreasuryEntry"."id"
                   AND r."version" = public."TreasuryEntry"."version" AND r."byDiscordId" = p_subject)) THEN v_label ELSE "lastModifiedBy" END,
    "comment" = CASE WHEN "recordedByDiscordId" = p_subject AND "comment" IS NOT NULL THEN '[effacé]' ELSE "comment" END
  WHERE "recordedByDiscordId" = p_subject OR "lastModifiedBy" = p_subject
     OR ("lastModifiedBy" IS NOT NULL AND "lastModifiedBy" = v_uname)
     OR EXISTS (SELECT 1 FROM public."TreasuryEntryRevision" r WHERE r."entryId" = public."TreasuryEntry"."id"
                AND r."version" = public."TreasuryEntry"."version" AND r."byDiscordId" = p_subject);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryEntry', v_n);

  UPDATE public."TreasuryEntryRevision" SET
    "byDiscordId" = CASE WHEN "byDiscordId" = p_subject THEN v_pseudo ELSE "byDiscordId" END,
    "byName" = CASE WHEN "byDiscordId" = p_subject THEN v_label ELSE "byName" END,
    "previousComment" = NULL, "newComment" = NULL, "reason" = '[motif effacé]'
  WHERE "byDiscordId" = p_subject OR "entryId" IN (SELECT e."id" FROM public."TreasuryEntry" e WHERE e."recordedByDiscordId" = v_pseudo);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryEntryRevision', v_n);

  UPDATE public."TreasuryInitialization" SET
    "createdByDiscordId" = v_pseudo, "createdByName" = v_label, "note" = '[effacé]'
  WHERE "createdByDiscordId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryInitialization', v_n);

  UPDATE public."TreasuryReconciliation" SET
    "createdByDiscordId" = v_pseudo, "createdByName" = v_label, "note" = NULL
  WHERE "createdByDiscordId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryReconciliation', v_n);

  UPDATE public."TreasuryCategory" SET
    "createdBy" = CASE WHEN "createdBy" = p_subject OR "createdBy" = v_uname THEN v_pseudo ELSE "createdBy" END,
    "updatedBy" = CASE WHEN "updatedBy" = p_subject OR "updatedBy" = v_uname THEN v_pseudo ELSE "updatedBy" END
  WHERE "createdBy" = p_subject OR "updatedBy" = p_subject OR ("createdBy" IS NOT NULL AND "createdBy" = v_uname)
     OR ("updatedBy" IS NOT NULL AND "updatedBy" = v_uname);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('TreasuryCategory', v_n);

  -- Texte libre d'AUTRES personnes qui mentionne le membre (option explicite, noms de 4 caractères ou plus).
  IF v_re IS NOT NULL THEN
    UPDATE public."Contribution" SET "comment" = public.robrun_privacy_scrub("comment", v_re) WHERE "comment" ~* v_re;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('scrub.Contribution', v_n);
    UPDATE public."ContributionRevision" SET "previousComment" = public.robrun_privacy_scrub("previousComment", v_re),
      "newComment" = public.robrun_privacy_scrub("newComment", v_re), "reason" = public.robrun_privacy_scrub("reason", v_re)
      WHERE "previousComment" ~* v_re OR "newComment" ~* v_re OR "reason" ~* v_re;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('scrub.ContributionRevision', v_n);
    UPDATE public."TreasuryEntry" SET "comment" = public.robrun_privacy_scrub("comment", v_re) WHERE "comment" ~* v_re;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('scrub.TreasuryEntry', v_n);
    UPDATE public."TreasuryEntryRevision" SET "previousComment" = public.robrun_privacy_scrub("previousComment", v_re),
      "newComment" = public.robrun_privacy_scrub("newComment", v_re), "reason" = public.robrun_privacy_scrub("reason", v_re)
      WHERE "previousComment" ~* v_re OR "newComment" ~* v_re OR "reason" ~* v_re;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('scrub.TreasuryEntryRevision', v_n);
    UPDATE public."TreasuryInitialization" SET "note" = public.robrun_privacy_scrub("note", v_re) WHERE "note" ~* v_re;
    UPDATE public."TreasuryReconciliation" SET "note" = public.robrun_privacy_scrub("note", v_re) WHERE "note" ~* v_re;
  END IF;

  -- Annonces : auteur pseudonymisé ; titre et contenu nettoyés des mentions si l'option est active. Les messages Discord déjà
  -- publiés sont remis en file pour être MODIFIÉS par le bot (le nom de l'auteur figure dans l'embed).
  WITH changed AS (
    UPDATE public."Announcement" SET
      "createdById" = CASE WHEN "createdById" = p_subject THEN v_pseudo ELSE "createdById" END,
      "createdBy" = CASE WHEN "createdById" = p_subject THEN v_label ELSE "createdBy" END,
      "updatedBy" = CASE WHEN "createdById" = p_subject OR ("updatedBy" IS NOT NULL AND "updatedBy" = v_uname) THEN v_label ELSE "updatedBy" END,
      "title" = CASE WHEN v_re IS NOT NULL THEN public.robrun_privacy_scrub("title", v_re) ELSE "title" END,
      "content" = CASE WHEN v_re IS NOT NULL THEN public.robrun_privacy_scrub("content", v_re) ELSE "content" END,
      "version" = "version" + 1
    WHERE "createdById" = p_subject OR ("updatedBy" IS NOT NULL AND "updatedBy" = v_uname)
       OR (v_re IS NOT NULL AND ("title" ~* v_re OR "content" ~* v_re))
    RETURNING "id", "version"
  )
  UPDATE public."AnnouncementDiscord" d SET
    "desiredVersion" = c."version", "status" = 'PENDING', "attempts" = 0, "lastError" = NULL,
    "nextAttemptAt" = to_timestamp(0), "lockedUntil" = NULL
  FROM changed c
  WHERE d."announcementId" = c."id" AND d."messageId" IS NOT NULL AND d."status" <> 'DELETED' AND NOT d."deleteRequested";
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('AnnouncementDiscord.requeued', v_n);

  UPDATE public."AnnouncementDiscord" SET "requestedBy" = v_pseudo WHERE "requestedBy" = p_subject OR "requestedBy" = v_uname;
  UPDATE public."SiteSettings" SET "updatedBy" = v_label WHERE v_uname IS NOT NULL AND "updatedBy" = v_uname;
  UPDATE public."AnnouncementDiscordSettings" SET "updatedBy" = v_label WHERE v_uname IS NOT NULL AND "updatedBy" = v_uname;
  UPDATE public."DiscordCommandSetting" SET "updatedBy" = v_pseudo WHERE "updatedBy" = p_subject;
  UPDATE public."PermissionTemplate" SET "updatedBy" = v_pseudo WHERE "updatedBy" = p_subject;

  UPDATE public."AuditLog" SET
    "actorDiscordId" = CASE WHEN "actorDiscordId" = p_subject THEN v_pseudo ELSE "actorDiscordId" END,
    "actorName" = CASE WHEN "actorDiscordId" = p_subject THEN v_label ELSE "actorName" END,
    "targetId" = CASE WHEN "targetId" = p_subject THEN v_pseudo ELSE "targetId" END,
    "ip" = CASE WHEN "actorDiscordId" = p_subject THEN NULL ELSE "ip" END
  WHERE "actorDiscordId" = p_subject OR "targetId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('AuditLog', v_n);

  UPDATE public."PrivacyRequest" SET "subjectDiscordId" = v_pseudo, "message" = NULL WHERE "subjectDiscordId" = p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('PrivacyRequest', v_n);
  UPDATE public."PrivacyRequest" SET "handledBy" = v_pseudo WHERE "handledBy" = p_subject;
  UPDATE public."PrivacyRequestApproval" SET "approverDiscordId" = v_pseudo WHERE "approverDiscordId" = p_subject;
  UPDATE public."PrivacyLog" SET "actor" = v_pseudo WHERE "actor" = p_subject;

  DELETE FROM public."DiscordPendingAction" WHERE "actorDiscordId" = p_subject OR "targetDiscordId" = p_subject;
  DELETE FROM public."DiscordTreasuryPending" WHERE "actorDiscordId" = p_subject;
  DELETE FROM public."RateLimitBucket" WHERE "key" LIKE '%' || p_subject || '%';
  IF v_user."id" IS NOT NULL THEN
    DELETE FROM public."Session" WHERE "userId" = v_user."id";
    DELETE FROM public."User" WHERE "discordId" = p_subject;
  END IF;
  RETURN jsonb_build_object('pseudonym', v_pseudo, 'counts', v_counts);
END;
$$;

-- 6. Effacement exécuté : exige une demande d'effacement APPROUVÉE (deux validations distinctes, ou une seule justifiée après 20 jours
--    pour ne jamais bloquer l'échéance légale), délai de rétractation écoulé. Idempotent (statut final), verrouillé par ligne.
CREATE FUNCTION "robrun_privacy_erase_member"(p_request text, p_scrub boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  r public."PrivacyRequest"%ROWTYPE;
  v_distinct integer;
  v_just integer;
  v_subject text;
  v_res jsonb;
BEGIN
  SELECT * INTO r FROM public."PrivacyRequest" WHERE "id" = p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable' USING ERRCODE = 'P0002'; END IF;
  IF r."type" <> 'ERASURE' OR r."status" <> 'APPROVED' THEN
    RAISE EXCEPTION 'Cette demande n''est pas une demande d''effacement approuvée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF r."executeAfter" IS NULL OR r."executeAfter" > now() THEN
    RAISE EXCEPTION 'Délai de rétractation en cours' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT count(DISTINCT a."approverDiscordId") INTO v_distinct FROM public."PrivacyRequestApproval" a
    WHERE a."requestId" = r."id" AND a."approverDiscordId" <> r."subjectDiscordId";
  SELECT count(*) INTO v_just FROM public."PrivacyRequestApproval" a
    WHERE a."requestId" = r."id" AND a."approverDiscordId" <> r."subjectDiscordId" AND char_length(btrim(coalesce(a."justification", ''))) >= 10;
  IF NOT (v_distinct >= 2 OR (v_distinct >= 1 AND v_just >= 1 AND now() >= r."receivedAt" + interval '20 days')) THEN
    RAISE EXCEPTION 'Validations insuffisantes' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_subject := r."subjectDiscordId";
  v_res := public.robrun_privacy_anonymize(v_subject, p_scrub);
  INSERT INTO public."PrivacyExclusion" ("discordId", "requestId") VALUES (v_subject, p_request) ON CONFLICT DO NOTHING;
  UPDATE public."PrivacyRequest" SET "status" = 'COMPLETED', "resolvedAt" = now(), "version" = "version" + 1 WHERE "id" = p_request;
  INSERT INTO public."PrivacyLog" ("id", "kind", "requestId", "details")
  VALUES (replace(gen_random_uuid()::text, '-', ''), 'erasure.executed', p_request,
          jsonb_build_object('pseudonym', v_res->>'pseudonym', 'scrubMentions', p_scrub, 'counts', v_res->'counts',
          'approvers', (SELECT jsonb_agg(DISTINCT a."approverDiscordId") FROM public."PrivacyRequestApproval" a WHERE a."requestId" = p_request)));
  RETURN v_res;
END;
$$;

-- 7. Purges à durée configurée : n'agissent que si le réglage correspondant est ACTIVÉ (désactivé par défaut) ; durées lues en base.
CREATE FUNCTION "robrun_privacy_purge"(p_kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s public."PrivacySettings"%ROWTYPE;
  v_n bigint := 0;
  v_subject text;
BEGIN
  SELECT * INTO s FROM public."PrivacySettings" WHERE "id" = 'privacy';
  IF NOT FOUND THEN RETURN jsonb_build_object('skipped', 'no_settings'); END IF;
  IF p_kind = 'ip' THEN
    IF NOT s."purgeIpEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    UPDATE public."AuditLog" SET "ip" = NULL WHERE "ip" IS NOT NULL AND "createdAt" < now() - make_interval(days => s."ipRetentionDays");
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_kind = 'auth' THEN
    IF NOT s."purgeAuthEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    DELETE FROM public."AuditLog" WHERE "category" = 'AUTH' AND "createdAt" < now() - make_interval(days => s."authRetentionDays");
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_kind = 'audit' THEN
    IF NOT s."purgeAuditEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    DELETE FROM public."AuditLog" WHERE "category" <> 'AUTH' AND "createdAt" < now() - make_interval(days => s."auditRetentionDays");
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_kind = 'announcements' THEN
    IF NOT s."purgeAnnouncementsEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    -- Jamais une annonce dont le message est encore publié sur Discord (il resterait orphelin).
    DELETE FROM public."Announcement" a WHERE a."archivedAt" IS NOT NULL
      AND a."archivedAt" < now() - make_interval(days => s."announcementRetentionDays")
      AND NOT EXISTS (SELECT 1 FROM public."AnnouncementDiscord" d WHERE d."announcementId" = a."id" AND d."messageId" IS NOT NULL AND d."status" <> 'DELETED');
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_kind = 'former_members' THEN
    IF NOT s."anonymizeFormerEnabled" THEN RETURN jsonb_build_object('skipped', 'disabled'); END IF;
    FOR v_subject IN
      SELECT u."discordId" FROM public."User" u
      WHERE NOT u."inGuild" AND u."discordId" ~ '^[0-9]{17,20}$'
        AND coalesce(u."leftGuildAt", u."rolesVerifiedAt", u."updatedAt") < now() - make_interval(days => s."formerMemberRetentionDays")
      ORDER BY u."discordId" LIMIT 100
    LOOP
      PERFORM public.robrun_privacy_anonymize(v_subject, false);
      v_n := v_n + 1;
    END LOOP;
  ELSE
    RAISE EXCEPTION 'Type de purge inconnu' USING ERRCODE = '22023';
  END IF;
  IF v_n > 0 THEN
    INSERT INTO public."PrivacyLog" ("id", "kind", "details")
    VALUES (replace(gen_random_uuid()::text, '-', ''), 'purge.' || p_kind, jsonb_build_object('count', v_n));
  END IF;
  RETURN jsonb_build_object('kind', p_kind, 'count', v_n);
END;
$$;

-- 8. Propriétaire dédié, droits d'exécution restreints, retrait du droit de création.
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_erase_member"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_purge"(text) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_erase_member"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_purge"(text) FROM PUBLIC;
-- Le propriétaire (robrun_privacy) garde EXECUTE ; `anonymize` n'est appelable que par les deux fonctions ci-dessus.

-- 9. Rôle applicatif (s'il existe déjà ; sinon `docker/postgres-init/01-app-role.sh` applique les mêmes droits) : jamais de droit
--    direct sur les historiques, exécution des seules fonctions gardées.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE "PrivacyRequest" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE "PrivacyRequest" TO robrun_app;
    REVOKE ALL ON TABLE "PrivacyRequestApproval" FROM robrun_app;
    GRANT SELECT, INSERT ON TABLE "PrivacyRequestApproval" TO robrun_app;
    REVOKE ALL ON TABLE "PrivacyLog" FROM robrun_app;
    GRANT SELECT, INSERT ON TABLE "PrivacyLog" TO robrun_app;
    REVOKE ALL ON TABLE "PrivacySettings" FROM robrun_app;
    GRANT SELECT, UPDATE ON TABLE "PrivacySettings" TO robrun_app;
    REVOKE ALL ON TABLE "PrivacyExclusion" FROM robrun_app;
    GRANT SELECT, DELETE ON TABLE "PrivacyExclusion" TO robrun_app;
    GRANT EXECUTE ON FUNCTION "robrun_privacy_erase_member"(text, boolean) TO robrun_app;
    GRANT EXECUTE ON FUNCTION "robrun_privacy_purge"(text) TO robrun_app;
  END IF;
END $$;
