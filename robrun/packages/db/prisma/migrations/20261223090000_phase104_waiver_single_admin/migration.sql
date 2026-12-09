-- Phase 10.4 : une dérogation de diffusion d'automatisation est accordée par UN administrateur principal, sans expiration.
-- Additive et prudente : aucune dérogation active n'est supprimée (elle devient simplement sans échéance) ; les propositions jamais
-- confirmées sont clôturées. La traçabilité (qui, quand, quel salon) reste portée par la ligne et par le journal d'audit.
-- Ne concerne NI les Wipes, NI les effacements RGPD, NI les purges (leurs doubles validations sont inchangées).

ALTER TABLE "AutomationWaiver" DROP CONSTRAINT "AutomationWaiver_two_person_check";
ALTER TABLE "AutomationWaiver" ALTER COLUMN "expiresAt" DROP NOT NULL;

-- Propositions jamais confirmées ET autorisations déjà expirées (donc sans effet jusqu'ici) : clôturées, jamais réactivées.
UPDATE "AutomationWaiver" SET "status" = 'REVOKED', "revokedAt" = now()
  WHERE "status" = 'PROPOSED' OR ("status" = 'ACTIVE' AND "expiresAt" IS NOT NULL AND "expiresAt" <= now());
UPDATE "AutomationWaiver" SET "expiresAt" = NULL WHERE "status" = 'ACTIVE';

ALTER TABLE "AutomationWaiver"
  ADD CONSTRAINT "AutomationWaiver_granted_check" CHECK (
    "status" <> 'ACTIVE' OR ("confirmedBy" IS NOT NULL AND "confirmedAt" IS NOT NULL)
  );

-- Garde en base : une autorisation ne change jamais de salon, de mode, d'empreinte ni d'auteur ; elle ne peut qu'être révoquée (définitivement).
-- Le rôle d'anonymisation (RGPD) ne peut modifier que les identités (proposedBy, confirmedBy, revokedBy).
CREATE FUNCTION "AutomationWaiver_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."automationKey" IS DISTINCT FROM OLD."automationKey" OR NEW."channelId" IS DISTINCT FROM OLD."channelId"
     OR NEW."delivery" IS DISTINCT FROM OLD."delivery" OR NEW."configHash" IS DISTINCT FROM OLD."configHash"
     OR NEW."status" IS DISTINCT FROM OLD."status" AND current_user = 'robrun_privacy' THEN
    RAISE EXCEPTION 'AutomationWaiver : salon, mode, empreinte et statut sont immuables' USING ERRCODE = 'check_violation';
  END IF;
  IF current_user = 'robrun_privacy' THEN
    RETURN NEW;
  END IF;
  IF OLD."status" = 'REVOKED' THEN
    RAISE EXCEPTION 'AutomationWaiver : une autorisation révoquée est définitive' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."proposedBy" IS DISTINCT FROM OLD."proposedBy" OR NEW."proposedAt" IS DISTINCT FROM OLD."proposedAt"
     OR NEW."confirmedBy" IS DISTINCT FROM OLD."confirmedBy" OR NEW."confirmedAt" IS DISTINCT FROM OLD."confirmedAt"
     OR NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt"
     OR (NEW."status" IS DISTINCT FROM OLD."status" AND NEW."status" <> 'REVOKED') THEN
    RAISE EXCEPTION 'AutomationWaiver : seule la révocation est permise' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "AutomationWaiver_guard" BEFORE UPDATE ON "AutomationWaiver" FOR EACH ROW EXECUTE FUNCTION "AutomationWaiver_guard"();
