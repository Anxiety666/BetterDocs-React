-- Phase 12.4/12.5 : droits EXACTS du rôle `robrun_bot` quand il existe déjà au moment des migrations (volume neuf : le script de rôles passe avant `migrate`).
-- Sans cette migration, un bot créé avant les tables recevait les privilèges par défaut (trop larges sur les conversations de l'assistant) et n'avait pas
-- l'écriture des opérations de départ collectif (`/wipe`), pourtant bornée par le garde-fou différé `robrun_bot_event_guard`. Migration additive et idempotente ;
-- le script `docker/postgres-init/01-app-role.sh` applique les mêmes droits aux installations existantes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."ClanEvent", public."ClanEventRole", public."ClanEventParticipation", public."ClanEventDiscord", public."ClanEventReminder",
      public."ClanEventNotice", public."ClanEventSettings", public."WipeDeparture", public."WipeSettings",
      public."AssistantSettings", public."AssistantQuestionLog", public."AssistantPreference", public."AssistantConversation", public."AssistantMessage",
      public."AssistantFeedback" FROM robrun_bot;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ClanEvent", public."ClanEventParticipation", public."ClanEventDiscord", public."ClanEventReminder",
      public."ClanEventNotice", public."WipeDeparture" TO robrun_bot;
    GRANT SELECT, INSERT, DELETE ON TABLE public."ClanEventRole" TO robrun_bot;
    GRANT SELECT ON TABLE public."ClanEventSettings", public."WipeSettings", public."AssistantSettings" TO robrun_bot;
    GRANT INSERT ON TABLE public."AssistantQuestionLog" TO robrun_bot;
  END IF;
END
$$;
