-- Phase 13.4.1 : le clic « Absent » (bot) retire le membre de la composition d'équipe. Le bot reçoit SELECT + DELETE sur cette seule table
-- (jamais INSERT ni UPDATE). Migration additive : la précédente (20270320090000) reste immuable.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    GRANT SELECT, DELETE ON TABLE "OperationRosterEntry" TO robrun_bot;
  END IF;
END $$;
