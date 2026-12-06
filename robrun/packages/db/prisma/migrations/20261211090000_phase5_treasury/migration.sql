-- Phase 5 — banque et trésorerie du clan (argent VIRTUEL).
-- Migration ADDITIVE : aucune table ni colonne existante n'est modifiée ou supprimée, aucune donnée existante n'est touchée,
-- AUCUNE permission n'est accordée. Les contributions de la phase 3 ne sont pas copiées : le solde les lit directement.

-- CreateEnum
CREATE TYPE "TreasuryDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "TreasuryEntryKind" AS ENUM ('INCOME', 'EXPENSE', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "TreasuryCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "direction" "TreasuryDirection" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedBy" TEXT,

    CONSTRAINT "TreasuryCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreasuryInitialization" (
    "id" TEXT NOT NULL,
    "amount" DECIMAL(24,0) NOT NULL,
    "effectiveAt" TIMESTAMPTZ(3) NOT NULL,
    "note" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdByDiscordId" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TreasuryInitialization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreasuryEntry" (
    "id" TEXT NOT NULL,
    "kind" "TreasuryEntryKind" NOT NULL,
    "direction" "TreasuryDirection" NOT NULL,
    "categoryId" TEXT,
    "amount" DECIMAL(24,0) NOT NULL,
    "originalAmount" DECIMAL(24,0) NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "comment" TEXT,
    "status" "ContributionStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "idempotencyKey" TEXT NOT NULL,
    "recordedByDiscordId" TEXT NOT NULL,
    "recordedByName" TEXT NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL,
    "lastModifiedAt" TIMESTAMPTZ(3),
    "lastModifiedBy" TEXT,
    "source" TEXT NOT NULL DEFAULT 'site',

    CONSTRAINT "TreasuryEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreasuryEntryRevision" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "kind" "ContributionRevisionKind" NOT NULL,
    "version" INTEGER NOT NULL,
    "previousAmount" DECIMAL(24,0) NOT NULL,
    "newAmount" DECIMAL(24,0),
    "previousOccurredAt" TIMESTAMPTZ(3) NOT NULL,
    "newOccurredAt" TIMESTAMPTZ(3),
    "previousComment" TEXT,
    "newComment" TEXT,
    "previousCategoryId" TEXT,
    "newCategoryId" TEXT,
    "reason" TEXT NOT NULL,
    "byDiscordId" TEXT NOT NULL,
    "byName" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TreasuryEntryRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreasuryReconciliation" (
    "id" TEXT NOT NULL,
    "declaredAmount" DECIMAL(24,0) NOT NULL,
    "computedAmount" DECIMAL(24,0) NOT NULL,
    "gapAmount" DECIMAL(24,0) NOT NULL,
    "note" TEXT,
    "adjustmentEntryId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdByDiscordId" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TreasuryReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscordTreasuryPending" (
    "id" TEXT NOT NULL,
    "actorDiscordId" TEXT NOT NULL,
    "kind" "TreasuryEntryKind" NOT NULL,
    "categoryId" TEXT NOT NULL,
    "amount" DECIMAL(24,0) NOT NULL,
    "comment" TEXT,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),
    "entryId" TEXT,

    CONSTRAINT "DiscordTreasuryPending_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryCategory_direction_nameKey_key" ON "TreasuryCategory"("direction", "nameKey");

-- CreateIndex
CREATE INDEX "TreasuryInitialization_createdAt_idx" ON "TreasuryInitialization"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryInitialization_createdByDiscordId_idempotencyKey_key" ON "TreasuryInitialization"("createdByDiscordId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "TreasuryEntry_status_occurredAt_idx" ON "TreasuryEntry"("status", "occurredAt");

-- CreateIndex
CREATE INDEX "TreasuryEntry_occurredAt_idx" ON "TreasuryEntry"("occurredAt");

-- CreateIndex
CREATE INDEX "TreasuryEntry_categoryId_status_idx" ON "TreasuryEntry"("categoryId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryEntry_recordedByDiscordId_idempotencyKey_key" ON "TreasuryEntry"("recordedByDiscordId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "TreasuryEntryRevision_entryId_at_idx" ON "TreasuryEntryRevision"("entryId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryEntryRevision_entryId_version_key" ON "TreasuryEntryRevision"("entryId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryReconciliation_adjustmentEntryId_key" ON "TreasuryReconciliation"("adjustmentEntryId");

-- CreateIndex
CREATE INDEX "TreasuryReconciliation_createdAt_idx" ON "TreasuryReconciliation"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryReconciliation_createdByDiscordId_idempotencyKey_key" ON "TreasuryReconciliation"("createdByDiscordId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "DiscordTreasuryPending_status_expiresAt_idx" ON "DiscordTreasuryPending"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "DiscordTreasuryPending_actorDiscordId_createdAt_idx" ON "DiscordTreasuryPending"("actorDiscordId", "createdAt");

-- AddForeignKey
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "TreasuryCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryEntryRevision" ADD CONSTRAINT "TreasuryEntryRevision_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "TreasuryEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryReconciliation" ADD CONSTRAINT "TreasuryReconciliation_adjustmentEntryId_fkey" FOREIGN KEY ("adjustmentEntryId") REFERENCES "TreasuryEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Garde-fous portés par la base (en plus de la validation applicative).
ALTER TABLE "TreasuryCategory" ADD CONSTRAINT "TreasuryCategory_name_length" CHECK (char_length("name") BETWEEN 2 AND 40 AND char_length("nameKey") BETWEEN 2 AND 80);
ALTER TABLE "TreasuryInitialization" ADD CONSTRAINT "TreasuryInitialization_amount_range" CHECK ("amount" >= 0 AND "amount" <= 1000000000000000000);
ALTER TABLE "TreasuryInitialization" ADD CONSTRAINT "TreasuryInitialization_note_length" CHECK (char_length("note") BETWEEN 5 AND 300);
ALTER TABLE "TreasuryInitialization" ADD CONSTRAINT "TreasuryInitialization_key_length" CHECK (char_length("idempotencyKey") BETWEEN 16 AND 64);
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_amount_range" CHECK ("amount" >= 1 AND "amount" <= 1000000000000000);
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_original_amount_range" CHECK ("originalAmount" >= 1 AND "originalAmount" <= 1000000000000000);
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_comment_length" CHECK ("comment" IS NULL OR char_length("comment") <= 300);
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_key_length" CHECK (char_length("idempotencyKey") BETWEEN 16 AND 64);
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_kind_direction" CHECK (
  ("kind" = 'INCOME' AND "direction" = 'IN' AND "categoryId" IS NOT NULL)
  OR ("kind" = 'EXPENSE' AND "direction" = 'OUT' AND "categoryId" IS NOT NULL)
  OR ("kind" = 'ADJUSTMENT' AND "categoryId" IS NULL AND "comment" IS NOT NULL AND char_length("comment") >= 5)
);
ALTER TABLE "TreasuryEntry" ADD CONSTRAINT "TreasuryEntry_source" CHECK ("source" IN ('site', 'discord'));
ALTER TABLE "TreasuryEntryRevision" ADD CONSTRAINT "TreasuryEntryRevision_reason_length" CHECK (char_length("reason") BETWEEN 5 AND 300);
ALTER TABLE "TreasuryEntryRevision" ADD CONSTRAINT "TreasuryEntryRevision_amount_range" CHECK ("newAmount" IS NULL OR ("newAmount" >= 1 AND "newAmount" <= 1000000000000000));
ALTER TABLE "TreasuryReconciliation" ADD CONSTRAINT "TreasuryReconciliation_declared_range" CHECK ("declaredAmount" >= 0 AND "declaredAmount" <= 1000000000000000000);
ALTER TABLE "TreasuryReconciliation" ADD CONSTRAINT "TreasuryReconciliation_gap" CHECK ("gapAmount" = "declaredAmount" - "computedAmount");
ALTER TABLE "TreasuryReconciliation" ADD CONSTRAINT "TreasuryReconciliation_note_length" CHECK ("note" IS NULL OR char_length("note") <= 300);
ALTER TABLE "TreasuryReconciliation" ADD CONSTRAINT "TreasuryReconciliation_key_length" CHECK (char_length("idempotencyKey") BETWEEN 16 AND 64);
ALTER TABLE "DiscordTreasuryPending" ADD CONSTRAINT "DiscordTreasuryPending_status_check" CHECK ("status" IN ('pending', 'confirmed', 'cancelled', 'expired', 'refused'));
ALTER TABLE "DiscordTreasuryPending" ADD CONSTRAINT "DiscordTreasuryPending_amount_range" CHECK ("amount" >= 1 AND "amount" <= 1000000000000000);
ALTER TABLE "DiscordTreasuryPending" ADD CONSTRAINT "DiscordTreasuryPending_kind_check" CHECK ("kind" IN ('INCOME', 'EXPENSE'));

-- Catégories proposées par défaut (identifiants fixes ; modifiables et désactivables depuis le site, jamais supprimées).
INSERT INTO "TreasuryCategory" ("id", "name", "nameKey", "direction", "sortOrder", "isDefault") VALUES
  ('tcat-armes', 'Armes', 'armes', 'OUT', 10, true),
  ('tcat-munitions', 'Munitions', 'munitions', 'OUT', 20, true),
  ('tcat-vehicules', 'Véhicules', 'vehicules', 'OUT', 30, true),
  ('tcat-equipements', 'Équipements', 'equipements', 'OUT', 40, true),
  ('tcat-base', 'Amélioration de la base', 'amelioration de la base', 'OUT', 50, true),
  ('tcat-autres', 'Autres', 'autres', 'OUT', 90, true),
  ('tcat-recettes', 'Recettes collectives', 'recettes collectives', 'IN', 10, true),
  ('tcat-autres-recettes', 'Autres recettes', 'autres recettes', 'IN', 90, true)
ON CONFLICT DO NOTHING;

-- Historique PERMANENT, garanti PAR LA BASE : une opération n'est jamais supprimée, ses champs d'origine sont immuables, une annulation
-- est définitive, une régularisation est totalement immuable et toute modification exige une révision tracée.
CREATE OR REPLACE FUNCTION robrun_treasury_entry_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une opération de trésorerie n''est jamais supprimée (annulez-la avec un motif)' USING ERRCODE = 'insufficient_privilege';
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

CREATE TRIGGER "TreasuryEntry_guard"
  BEFORE UPDATE OR DELETE ON "TreasuryEntry"
  FOR EACH ROW EXECUTE FUNCTION robrun_treasury_entry_guard();

-- La catégorie d'une opération doit aller dans le même sens (recette/dépense), à la création comme à la correction.
CREATE OR REPLACE FUNCTION robrun_treasury_entry_category() RETURNS trigger AS $$
BEGIN
  IF NEW."categoryId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "TreasuryCategory" c WHERE c."id" = NEW."categoryId" AND c."direction" = NEW."direction"
  ) THEN
    RAISE EXCEPTION 'La catégorie ne correspond pas au sens de l''opération' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "TreasuryEntry_category_direction"
  BEFORE INSERT OR UPDATE ON "TreasuryEntry"
  FOR EACH ROW EXECUTE FUNCTION robrun_treasury_entry_category();

-- Une catégorie ne se supprime jamais et son sens ne change jamais (renommer ou désactiver reste possible).
CREATE OR REPLACE FUNCTION robrun_treasury_category_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une catégorie de trésorerie n''est jamais supprimée (désactivez-la)' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."direction" IS DISTINCT FROM OLD."direction" OR NEW."id" IS DISTINCT FROM OLD."id" THEN
    RAISE EXCEPTION 'Le sens d''une catégorie est immuable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "TreasuryCategory_guard"
  BEFORE UPDATE OR DELETE ON "TreasuryCategory"
  FOR EACH ROW EXECUTE FUNCTION robrun_treasury_category_guard();

-- Révisions, initialisations et rapprochements : ajout seul.
CREATE OR REPLACE FUNCTION robrun_treasury_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Cet historique est en ajout seul (% interdit)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "TreasuryEntryRevision_append_only" BEFORE UPDATE OR DELETE ON "TreasuryEntryRevision"
  FOR EACH ROW EXECUTE FUNCTION robrun_treasury_append_only();
CREATE TRIGGER "TreasuryInitialization_append_only" BEFORE UPDATE OR DELETE ON "TreasuryInitialization"
  FOR EACH ROW EXECUTE FUNCTION robrun_treasury_append_only();
CREATE TRIGGER "TreasuryReconciliation_append_only" BEFORE UPDATE OR DELETE ON "TreasuryReconciliation"
  FOR EACH ROW EXECUTE FUNCTION robrun_treasury_append_only();

-- Rôle d'exécution restreint (s'il existe) : jamais de DELETE sur la trésorerie, historiques en SELECT/INSERT seulement.
-- Sans ce rôle (développement), cette étape ne fait rien ; le script docker/postgres-init/01-app-role.sh applique les mêmes règles.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE "TreasuryEntry" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE "TreasuryEntry" TO robrun_app;
    REVOKE ALL ON TABLE "TreasuryCategory" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE "TreasuryCategory" TO robrun_app;
    REVOKE ALL ON TABLE "TreasuryEntryRevision" FROM robrun_app;
    GRANT SELECT, INSERT ON TABLE "TreasuryEntryRevision" TO robrun_app;
    REVOKE ALL ON TABLE "TreasuryInitialization" FROM robrun_app;
    GRANT SELECT, INSERT ON TABLE "TreasuryInitialization" TO robrun_app;
    REVOKE ALL ON TABLE "TreasuryReconciliation" FROM robrun_app;
    GRANT SELECT, INSERT ON TABLE "TreasuryReconciliation" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DiscordTreasuryPending" TO robrun_app;
  END IF;
END
$$;
