-- Phase 4 : commandes Discord. Migration ADDITIVE (trois nouvelles tables) : aucune donnée existante n'est touchée,
-- aucune permission n'est accordée, aucune règle métier n'est modifiée.

CREATE TABLE "DiscordCommandSetting" (
    "command" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "allowPublic" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscordCommandSetting_pkey" PRIMARY KEY ("command")
);

CREATE TABLE "DiscordCommandRegistration" (
    "id" TEXT NOT NULL DEFAULT 'guild',
    "requestedAt" TIMESTAMPTZ(3),
    "registeredAt" TIMESTAMPTZ(3),
    "definitionHash" TEXT,
    "commandCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'never',
    "lastError" TEXT,
    "applicationId" TEXT,

    CONSTRAINT "DiscordCommandRegistration_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DiscordPendingAction" (
    "id" TEXT NOT NULL,
    "actorDiscordId" TEXT NOT NULL,
    "kind" "TransactionKind" NOT NULL,
    "targetDiscordId" TEXT NOT NULL,
    "amount" DECIMAL(24,0) NOT NULL,
    "comment" TEXT,
    "contributedAt" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),
    "contributionId" TEXT,

    CONSTRAINT "DiscordPendingAction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DiscordPendingAction_status_expiresAt_idx" ON "DiscordPendingAction"("status", "expiresAt");
CREATE INDEX "DiscordPendingAction_actorDiscordId_createdAt_idx" ON "DiscordPendingAction"("actorDiscordId", "createdAt");

-- Garde-fous de cohérence (défense en profondeur) : valeurs d'état connues, montant dans la même plage que les contributions.
ALTER TABLE "DiscordCommandRegistration" ADD CONSTRAINT "DiscordCommandRegistration_status_check" CHECK ("status" IN ('never', 'ok', 'error'));
ALTER TABLE "DiscordPendingAction" ADD CONSTRAINT "DiscordPendingAction_status_check" CHECK ("status" IN ('pending', 'confirmed', 'cancelled', 'expired', 'refused'));
ALTER TABLE "DiscordPendingAction" ADD CONSTRAINT "DiscordPendingAction_amount_range" CHECK ("amount" >= 1 AND "amount" <= 1000000000000000);
