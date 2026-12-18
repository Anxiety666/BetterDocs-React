-- Phase 13.4.1 : le bouton « Briefing » et `/wipe infos` (bot) affichent le matériel PLANIFIÉ d'une opération (liste du responsable : libellé, quantité, portée).
-- Le bot reçoit SELECT seulement sur cette table (jamais d'écriture) ; l'équipement DÉCLARÉ des membres (`MemberGear`) reste fermé. Migration additive : les précédentes restent immuables.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    GRANT SELECT ON TABLE "OperationLoadoutItem" TO robrun_bot;
  END IF;
END $$;
