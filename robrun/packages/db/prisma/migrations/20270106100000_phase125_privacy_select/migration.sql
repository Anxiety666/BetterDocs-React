-- Phase 12.5 : correctif des droits du rôle `robrun_privacy`.
-- L'anonymisation retire `updatedById` / `reviewedById` des modules et des changements de la veille : un UPDATE ... WHERE exige aussi SELECT.
-- Additif : aucune table ni donnée modifiée.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT ON TABLE public."AcademyModule", public."KnowledgeChange" TO robrun_privacy;
  END IF;
END
$$;
