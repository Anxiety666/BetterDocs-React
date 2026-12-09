-- Correctif de la phase 11 : sans rôle PostgreSQL dédié au bot, le bot utilise `robrun_app` ; le bouton « Ne plus recevoir de rappels »
-- doit alors pouvoir enregistrer le refus (INSERT). Toujours aucun UPDATE ni DELETE : un refus est définitif et conservé.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    GRANT INSERT ON TABLE public."ReminderOptOut" TO robrun_app;
  END IF;
END $$;
