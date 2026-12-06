-- Phase 3 (complément) : comptabilité individuelle. Chaque transaction a une CATÉGORIE : argent rapporté (CONTRIBUTION) ou
-- argent dépensé par le clan pour le joueur (EXPENSE). Migration ADDITIVE : les lignes existantes (dons) deviennent des
-- CONTRIBUTION, aucun montant ni date n'est modifié, aucune permission n'est accordée.
CREATE TYPE "TransactionKind" AS ENUM ('CONTRIBUTION', 'EXPENSE');

ALTER TABLE "Contribution" ADD COLUMN "kind" "TransactionKind" NOT NULL DEFAULT 'CONTRIBUTION';

CREATE INDEX "Contribution_memberDiscordId_kind_status_idx" ON "Contribution"("memberDiscordId", "kind", "status");
CREATE INDEX "Contribution_kind_status_contributedAt_idx" ON "Contribution"("kind", "status", "contributedAt");

-- La catégorie est immuable (un don ne devient jamais une dépense) : même garde que les autres champs d'origine.
CREATE OR REPLACE FUNCTION robrun_contribution_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une contribution n''est jamais supprimée (annulez-la avec un motif)' USING ERRCODE = 'insufficient_privilege';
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
