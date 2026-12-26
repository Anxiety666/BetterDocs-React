-- Phase 13.7.4 (revue de sécurité) : le bot s'exécute avec le rôle applicatif (DATABASE_URL) ; robrun_bot est facultatif.
-- Les deux rôles doivent donc pouvoir écrire et purger les notifications temps réel (identifiants seulement, jamais de contenu).
-- Aucune permission du catalogue n'est accordée ici. Ne modifie aucune migration commitée.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."DiscordCenterEvent" FROM robrun_app;
    GRANT SELECT, INSERT, DELETE ON TABLE public."DiscordCenterEvent" TO robrun_app;
    GRANT USAGE ON SEQUENCE public."DiscordCenterEvent_id_seq" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    -- Les purges filtrent sur kind et createdAt : SELECT sur toutes les colonnes (ne contiennent que des identifiants).
    GRANT SELECT ON TABLE public."DiscordCenterEvent" TO robrun_bot;
    -- La lecture des réglages filtre sur l'identifiant de la ligne.
    GRANT SELECT ("id") ON TABLE public."DiscordCenterSettings" TO robrun_bot;
  END IF;
END $$;
