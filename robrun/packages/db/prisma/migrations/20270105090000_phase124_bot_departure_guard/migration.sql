-- Phase 12.4 : le rôle PostgreSQL restreint du bot (`robrun_bot`) peut écrire UNIQUEMENT les opérations de départ collectif (`/wipe`).
-- Les droits de table sont fixés par docker/postgres-init/01-app-role.sh ; ce garde-fou, différé jusqu'à la validation de la transaction,
-- refuse toute écriture du bot sur une opération (ou ses rôles ciblés, rappels, avis, publication) qui n'a pas de ligne WipeDeparture.
-- Les autres rôles (propriétaire, robrun_app) ne sont pas concernés. Migration additive.
CREATE OR REPLACE FUNCTION public."robrun_bot_event_guard"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
  eid text;
BEGIN
  IF current_user <> 'robrun_bot' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    v := to_jsonb(OLD);
  ELSE
    v := to_jsonb(NEW);
  END IF;
  IF TG_TABLE_NAME = 'ClanEvent' THEN
    eid := v ->> 'id';
  ELSE
    eid := v ->> 'eventId';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."WipeDeparture" WHERE "eventId" = eid) THEN
    RAISE EXCEPTION 'robrun_bot ne peut écrire que les opérations de départ collectif' USING ERRCODE = '42501';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "ClanEvent_bot_guard" AFTER INSERT OR UPDATE ON public."ClanEvent"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public."robrun_bot_event_guard"();
CREATE CONSTRAINT TRIGGER "ClanEventRole_bot_guard" AFTER INSERT OR DELETE ON public."ClanEventRole"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public."robrun_bot_event_guard"();
CREATE CONSTRAINT TRIGGER "ClanEventReminder_bot_guard" AFTER INSERT ON public."ClanEventReminder"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public."robrun_bot_event_guard"();
CREATE CONSTRAINT TRIGGER "ClanEventNotice_bot_guard" AFTER INSERT ON public."ClanEventNotice"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public."robrun_bot_event_guard"();
CREATE CONSTRAINT TRIGGER "ClanEventDiscord_bot_guard" AFTER INSERT ON public."ClanEventDiscord"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public."robrun_bot_event_guard"();
