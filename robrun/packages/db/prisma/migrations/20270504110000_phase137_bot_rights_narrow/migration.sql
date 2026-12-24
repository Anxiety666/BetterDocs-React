-- Phase 13.7 (revue de sécurité) : le bot n'écrit que les compteurs d'échecs de AutomationSmart.
-- Droits par colonne : jamais l'atelier, les conditions, le plafond, l'archivage ni l'auteur.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AutomationSmart" FROM robrun_bot;
    GRANT SELECT ON TABLE public."AutomationSmart" TO robrun_bot;
    GRANT INSERT ("key", "consecutiveFailures", "autoStoppedAt", "autoStopReason", "updatedAt") ON TABLE public."AutomationSmart" TO robrun_bot;
    GRANT UPDATE ("consecutiveFailures", "autoStoppedAt", "autoStopReason", "updatedAt") ON TABLE public."AutomationSmart" TO robrun_bot;
  END IF;
END $$;
