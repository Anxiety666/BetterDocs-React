-- Phase 12.2 : administration de ZOBIUM INTELLIGENCE. Additive : deux tables, aucune table existante modifiée.
-- Réglages (une seule ligne) : activer/désactiver l'assistant par canal, limites d'usage par membre.
-- Journal des questions : AUCUN identifiant de membre. Le texte de la question n'est conservé que pour les réponses « sans réponse fiable »,
-- « précision demandée » ou signalées (pour enrichir l'encyclopédie) ; une réponse normale ne garde que son intention et sa mesure de temps.
-- Conservation : 30 jours (purge opportuniste par le service).
CREATE TABLE "AssistantSettings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "siteEnabled" BOOLEAN NOT NULL DEFAULT true,
  "discordEnabled" BOOLEAN NOT NULL DEFAULT true,
  "perMinute" INTEGER NOT NULL DEFAULT 20,
  "perDay" INTEGER NOT NULL DEFAULT 300,
  "logUnanswered" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssistantSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantSettings_singleton" CHECK ("id" = 'default'),
  CONSTRAINT "AssistantSettings_limits" CHECK ("perMinute" BETWEEN 1 AND 120 AND "perDay" BETWEEN 10 AND 5000)
);
INSERT INTO "AssistantSettings" ("id") VALUES ('default');

CREATE TABLE "AssistantQuestionLog" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "channel" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "intent" TEXT NOT NULL,
  "confidence" TEXT NOT NULL,
  "sources" INTEGER NOT NULL DEFAULT 0,
  "latencyMs" INTEGER NOT NULL DEFAULT 0,
  "question" TEXT,
  CONSTRAINT "AssistantQuestionLog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantQuestionLog_channel" CHECK ("channel" IN ('WEB','DISCORD','TEST')),
  CONSTRAINT "AssistantQuestionLog_status" CHECK ("status" IN ('ANSWER','CLARIFY','NO_ANSWER','LIMITED')),
  CONSTRAINT "AssistantQuestionLog_len" CHECK (char_length(coalesce("question", '')) <= 200)
);
CREATE INDEX "AssistantQuestionLog_createdAt_idx" ON "AssistantQuestionLog"("createdAt");
CREATE INDEX "AssistantQuestionLog_status_createdAt_idx" ON "AssistantQuestionLog"("status", "createdAt");

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."AssistantSettings", public."AssistantQuestionLog" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AssistantSettings" TO robrun_app;
    GRANT SELECT, INSERT, DELETE ON TABLE public."AssistantQuestionLog" TO robrun_app;
  END IF;
END $$;
