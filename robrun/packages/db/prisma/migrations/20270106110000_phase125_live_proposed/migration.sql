-- Phase 12.5 : ZOBIUM LIVE ne modifie plus une fiche publiée à la détection. La fiche proposée par la source est conservée ici
-- et n'est appliquée qu'après validation humaine (wiki.manage). Migration additive ; droits inchangés (table déjà couverte).
ALTER TABLE "KnowledgeChange" ADD COLUMN "proposed" JSONB;
