-- Phase 13.2.1 : évaluation positive « Réponse utile » (additif : élargit deux contraintes CHECK).
ALTER TABLE "AssistantFeedback" DROP CONSTRAINT "AssistantFeedback_status";
ALTER TABLE "AssistantFeedback" ADD CONSTRAINT "AssistantFeedback_status" CHECK ("status" IN ('OPEN','HANDLED','USEFUL'));
ALTER TABLE "AssistantFeedback" DROP CONSTRAINT "AssistantFeedback_reason";
ALTER TABLE "AssistantFeedback" ADD CONSTRAINT "AssistantFeedback_reason" CHECK ("reason" IN ('WRONG','OUTDATED','INCOMPLETE','OTHER','USEFUL'));
