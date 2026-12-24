-- Phase 13.7 — Atelier Discord : modèles de message enregistrables et réutilisables (contenu validé côté serveur, jamais de secret ni de salon).
CREATE TABLE "AutomationWorkshopTemplate" (
  "id"        TEXT NOT NULL,
  "name"      TEXT NOT NULL,
  "workshop"  JSONB NOT NULL DEFAULT '{}',
  "createdBy" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "AutomationWorkshopTemplate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AutomationWorkshopTemplate_shape" CHECK (char_length("name") BETWEEN 1 AND 60 AND jsonb_typeof("workshop") = 'object')
);
CREATE UNIQUE INDEX "AutomationWorkshopTemplate_name_key" ON "AutomationWorkshopTemplate"("name");

-- Droits EXPLICITES : le site lit, crée et supprime ses modèles ; le bot n'a aucun droit.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."AutomationWorkshopTemplate" FROM robrun_app;
    GRANT SELECT, INSERT, DELETE ON TABLE public."AutomationWorkshopTemplate" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AutomationWorkshopTemplate" FROM robrun_bot;
  END IF;
END $$;
