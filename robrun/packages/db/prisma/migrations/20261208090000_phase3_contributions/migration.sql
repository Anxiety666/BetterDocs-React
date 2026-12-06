-- Phase 3 — contributions financières (argent VIRTUEL), modèles de permissions.
-- Migration ADDITIVE : aucune table ni colonne existante n'est modifiée ou supprimée (deux colonnes NULLABLES sont ajoutées à "DiscordRole"),
-- aucune donnée n'est touchée et AUCUNE permission n'est accordée.

-- CreateEnum
CREATE TYPE "ContributionStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ContributionRevisionKind" AS ENUM ('CORRECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "DiscordRole" ADD COLUMN     "templateAppliedAt" TIMESTAMP(3),
ADD COLUMN     "templateKey" TEXT;

-- CreateTable
CREATE TABLE "Contribution" (
    "id" TEXT NOT NULL,
    "memberDiscordId" TEXT NOT NULL,
    "amount" DECIMAL(24,0) NOT NULL,
    "originalAmount" DECIMAL(24,0) NOT NULL,
    "contributedAt" TIMESTAMPTZ(3) NOT NULL,
    "comment" TEXT,
    "status" "ContributionStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "idempotencyKey" TEXT NOT NULL,
    "recordedByDiscordId" TEXT NOT NULL,
    "recordedByName" TEXT NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL,
    "lastModifiedAt" TIMESTAMPTZ(3),
    "lastModifiedBy" TEXT,

    CONSTRAINT "Contribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContributionRevision" (
    "id" TEXT NOT NULL,
    "contributionId" TEXT NOT NULL,
    "kind" "ContributionRevisionKind" NOT NULL,
    "version" INTEGER NOT NULL,
    "previousAmount" DECIMAL(24,0) NOT NULL,
    "newAmount" DECIMAL(24,0),
    "previousContributedAt" TIMESTAMPTZ(3) NOT NULL,
    "newContributedAt" TIMESTAMPTZ(3),
    "previousComment" TEXT,
    "newComment" TEXT,
    "reason" TEXT NOT NULL,
    "byDiscordId" TEXT NOT NULL,
    "byName" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ContributionRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PermissionTemplate" (
    "key" TEXT NOT NULL,
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PermissionTemplate_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "Contribution_memberDiscordId_contributedAt_idx" ON "Contribution"("memberDiscordId", "contributedAt");

-- CreateIndex
CREATE INDEX "Contribution_status_contributedAt_idx" ON "Contribution"("status", "contributedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_recordedByDiscordId_idempotencyKey_key" ON "Contribution"("recordedByDiscordId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "ContributionRevision_contributionId_at_idx" ON "ContributionRevision"("contributionId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "ContributionRevision_contributionId_version_key" ON "ContributionRevision"("contributionId", "version");

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_memberDiscordId_fkey" FOREIGN KEY ("memberDiscordId") REFERENCES "User"("discordId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionRevision" ADD CONSTRAINT "ContributionRevision_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "Contribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Garde-fous portés par la base (en plus de la validation applicative).
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_amount_range" CHECK ("amount" >= 1 AND "amount" <= 1000000000000000);
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_original_amount_range" CHECK ("originalAmount" >= 1 AND "originalAmount" <= 1000000000000000);
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_comment_length" CHECK ("comment" IS NULL OR char_length("comment") <= 300);
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_key_length" CHECK (char_length("idempotencyKey") BETWEEN 16 AND 64);
ALTER TABLE "ContributionRevision" ADD CONSTRAINT "ContributionRevision_reason_length" CHECK (char_length("reason") BETWEEN 5 AND 300);
ALTER TABLE "ContributionRevision" ADD CONSTRAINT "ContributionRevision_amount_range" CHECK ("newAmount" IS NULL OR ("newAmount" >= 1 AND "newAmount" <= 1000000000000000));
ALTER TABLE "PermissionTemplate" ADD CONSTRAINT "PermissionTemplate_key" CHECK ("key" IN ('membre', 'capitaine', 'fondateur'));
ALTER TABLE "DiscordRole" ADD CONSTRAINT "DiscordRole_templateKey" CHECK ("templateKey" IS NULL OR "templateKey" IN ('membre', 'capitaine', 'fondateur'));

-- Historique PERMANENT, garanti PAR LA BASE : une contribution n'est jamais supprimée, ses champs d'origine sont immuables,
-- une annulation est définitive et toute modification exige une révision tracée (motif, auteur, valeurs avant/après).
CREATE OR REPLACE FUNCTION robrun_contribution_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une contribution n''est jamais supprimée (annulez-la avec un motif)' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."memberDiscordId" IS DISTINCT FROM OLD."memberDiscordId"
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

CREATE TRIGGER "Contribution_guard"
  BEFORE UPDATE OR DELETE ON "Contribution"
  FOR EACH ROW EXECUTE FUNCTION robrun_contribution_guard();

CREATE OR REPLACE FUNCTION robrun_contribution_revision_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'L''historique des révisions est en ajout seul (% interdit)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ContributionRevision_append_only"
  BEFORE UPDATE OR DELETE ON "ContributionRevision"
  FOR EACH ROW EXECUTE FUNCTION robrun_contribution_revision_immutable();

-- Rôle d'exécution restreint (s'il existe) : jamais de DELETE sur les contributions, révisions en SELECT/INSERT seulement.
-- Sans ce rôle (développement), cette étape ne fait rien ; le script docker/postgres-init/01-app-role.sh applique les mêmes règles.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE "Contribution" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE "Contribution" TO robrun_app;
    REVOKE ALL ON TABLE "ContributionRevision" FROM robrun_app;
    GRANT SELECT, INSERT ON TABLE "ContributionRevision" TO robrun_app;
  END IF;
END
$$;
