-- Phase 13.4.1 : le bot n'a besoin que du plan d'opération et de ses objectifs (annonce Discord, bouton Briefing).
-- Les tables personnelles du centre de commandement (disponibilités, équipement déclaré, escouades, missions,
-- compositions, listes) lui sont fermées. Migration sans effet si le rôle n'existe pas.
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    FOREACH t IN ARRAY ARRAY['OperationChecklistItem','OperationChecklistTick','OperationLoadoutItem','OperationRosterEntry','OperationSquad','OperationDebrief','MemberPreference','MemberAvailability','MemberGear','Squad','SquadMember','Mission','MissionComment','CommandSettings','MissionHistory'] LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM robrun_bot', t);
    END LOOP;
  END IF;
END $$;

-- Clé d'idempotence de création des opérations (parcours guidé, séries récurrentes).
ALTER TABLE "OperationPlan" ADD COLUMN "creationKey" TEXT;
CREATE UNIQUE INDEX "OperationPlan_creationKey_key" ON "OperationPlan"("creationKey");

-- Rappels proposés par défaut à la création d'une opération : aucun (désactivés par défaut).
ALTER TABLE "CommandSettings" ADD COLUMN "defaultReminderOffsets" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
