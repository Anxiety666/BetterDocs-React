-- Correctif 10.8 : exécution manuelle (« Exécuter maintenant »). Nouvelle valeur de nature d'exécution ; additive : les exécutions
-- existantes, leurs déclencheurs et les droits PostgreSQL sont inchangés.
ALTER TABLE "AutomationRun" DROP CONSTRAINT "AutomationRun_kind";
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_kind" CHECK ("kind" IN ('SCHEDULED', 'TEST', 'MANUAL'));
