-- Phase 13.2 : vecteurs sémantiques des passages d'encyclopédie (migration additive, aucune donnée existante modifiée).
CREATE TABLE "KnowledgeEmbedding" (
  "entryId"     TEXT NOT NULL,
  "ord"         INTEGER NOT NULL,
  "model"       TEXT NOT NULL,
  "dim"         INTEGER NOT NULL,
  "contentHash" TEXT NOT NULL,
  "vector"      DOUBLE PRECISION[],
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KnowledgeEmbedding_pkey" PRIMARY KEY ("entryId", "ord", "model"),
  CONSTRAINT "KnowledgeEmbedding_dim_check" CHECK ("dim" BETWEEN 8 AND 4096 AND cardinality("vector") = "dim"),
  CONSTRAINT "KnowledgeEmbedding_entry" FOREIGN KEY ("entryId") REFERENCES "KnowledgeEntry"("id") ON DELETE CASCADE
);
CREATE INDEX "KnowledgeEmbedding_model_idx" ON "KnowledgeEmbedding" ("model");

-- Droits EXPLICITES : le site lit et écrit ; le bot n'a AUCUN droit (il ne fait jamais de recherche sémantique).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."KnowledgeEmbedding" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."KnowledgeEmbedding" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."KnowledgeEmbedding" FROM robrun_bot;
  END IF;
END
$$;
