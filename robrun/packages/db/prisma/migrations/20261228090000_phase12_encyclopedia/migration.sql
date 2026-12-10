-- Phase 12 : encyclopédie ROB RUN (connaissances du JEU uniquement, aucune donnée de membre). Additive : sept tables, aucune table existante modifiée.
-- Recherche : pg_trgm (extension « trusted » de PostgreSQL ≥ 13) pour la tolérance aux fautes ; texte normalisé (sans accents, minuscules) par le service.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE "KnowledgeEntry" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "nameEn" TEXT NOT NULL,
  "nameFr" TEXT,
  "summary" TEXT NOT NULL DEFAULT '',
  "body" TEXT,
  "data" JSONB NOT NULL DEFAULT '{}',
  "difficulty" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "reliability" TEXT NOT NULL DEFAULT 'TO_CONFIRM',
  "gameVersion" TEXT,
  "verifiedAt" TIMESTAMPTZ(3),
  "origin" TEXT NOT NULL DEFAULT 'MANUAL',
  "lockedFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "importHash" TEXT,
  "synonyms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "nameSearch" TEXT NOT NULL DEFAULT '',
  "searchText" TEXT NOT NULL DEFAULT '',
  "outdatedNote" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "publishedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "KnowledgeEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KnowledgeEntry_slug_format" CHECK ("slug" ~ '^[a-z0-9][a-z0-9._-]{0,120}$'),
  CONSTRAINT "KnowledgeEntry_kind" CHECK ("kind" IN ('ITEM','KEY','WEAPON','ARMOR','VEHICLE','HEIST','GUIDE','TIP','GLOSSARY','MECHANIC','LOCATION')),
  CONSTRAINT "KnowledgeEntry_difficulty" CHECK ("difficulty" IS NULL OR "difficulty" IN ('BEGINNER','INTERMEDIATE','EXPERT')),
  CONSTRAINT "KnowledgeEntry_status" CHECK ("status" IN ('DRAFT','PUBLISHED','ARCHIVED')),
  CONSTRAINT "KnowledgeEntry_reliability" CHECK ("reliability" IN ('OFFICIAL','MULTI_SOURCE','COMMUNITY_TESTED','TO_CONFIRM','OUTDATED')),
  CONSTRAINT "KnowledgeEntry_origin" CHECK ("origin" IN ('IMPORT','MANUAL')),
  CONSTRAINT "KnowledgeEntry_sizes" CHECK (char_length("nameEn") BETWEEN 1 AND 120 AND char_length("summary") <= 600 AND ("body" IS NULL OR char_length("body") <= 60000))
);
CREATE UNIQUE INDEX "KnowledgeEntry_slug_key" ON "KnowledgeEntry"("slug");
CREATE INDEX "KnowledgeEntry_kind_status_category_idx" ON "KnowledgeEntry"("kind", "status", "category");
CREATE INDEX "KnowledgeEntry_status_updatedAt_idx" ON "KnowledgeEntry"("status", "updatedAt");
CREATE INDEX "KnowledgeEntry_name_trgm" ON "KnowledgeEntry" USING GIN ("nameSearch" gin_trgm_ops);
CREATE INDEX "KnowledgeEntry_fts" ON "KnowledgeEntry" USING GIN (to_tsvector('simple', "searchText"));

CREATE TABLE "KnowledgeSource" (
  "id" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "publisher" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "url" TEXT,
  "language" TEXT NOT NULL DEFAULT 'en',
  "retrievedAt" TIMESTAMPTZ(3) NOT NULL,
  "note" TEXT,
  CONSTRAINT "KnowledgeSource_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KnowledgeSource_url" CHECK ("url" IS NULL OR "url" ~ '^https://[^\s]+$'),
  CONSTRAINT "KnowledgeSource_entry" FOREIGN KEY ("entryId") REFERENCES "KnowledgeEntry"("id") ON DELETE CASCADE
);
CREATE INDEX "KnowledgeSource_entryId_idx" ON "KnowledgeSource"("entryId");

CREATE TABLE "KnowledgeRelation" (
  "fromId" TEXT NOT NULL,
  "toId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  CONSTRAINT "KnowledgeRelation_pkey" PRIMARY KEY ("fromId", "toId", "type"),
  CONSTRAINT "KnowledgeRelation_type" CHECK ("type" IN ('OPENS','REQUIRES','DROPS_IN','USES_AMMO','RELATED')),
  CONSTRAINT "KnowledgeRelation_from" FOREIGN KEY ("fromId") REFERENCES "KnowledgeEntry"("id") ON DELETE CASCADE,
  CONSTRAINT "KnowledgeRelation_to" FOREIGN KEY ("toId") REFERENCES "KnowledgeEntry"("id") ON DELETE CASCADE
);
CREATE INDEX "KnowledgeRelation_toId_idx" ON "KnowledgeRelation"("toId");

-- Passages indexables indépendamment (futur RAG) : un passage = un titre + un texte court, avec référence à la fiche.
CREATE TABLE "KnowledgeChunk" (
  "id" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "ord" INTEGER NOT NULL,
  "heading" TEXT NOT NULL DEFAULT '',
  "text" TEXT NOT NULL,
  "searchText" TEXT NOT NULL DEFAULT '',
  CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KnowledgeChunk_size" CHECK (char_length("text") <= 2000),
  CONSTRAINT "KnowledgeChunk_entry" FOREIGN KEY ("entryId") REFERENCES "KnowledgeEntry"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "KnowledgeChunk_entryId_ord_key" ON "KnowledgeChunk"("entryId", "ord");
CREATE INDEX "KnowledgeChunk_fts" ON "KnowledgeChunk" USING GIN (to_tsvector('simple', "searchText"));

-- Historique des modifications : ajout seul. L'auteur est dans AuditLog (même transaction), jamais ici.
CREATE TABLE "KnowledgeRevision" (
  "id" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "origin" TEXT NOT NULL,
  "changedFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "snapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KnowledgeRevision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KnowledgeRevision_entry" FOREIGN KEY ("entryId") REFERENCES "KnowledgeEntry"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "KnowledgeRevision_entryId_version_key" ON "KnowledgeRevision"("entryId", "version");

-- Journal des imports (un par source et par exécution) : sert à signaler une mise à jour du jeu et à ne pas réimporter pour rien.
CREATE TABLE "KnowledgeImportRun" (
  "id" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "startedAt" TIMESTAMPTZ(3) NOT NULL,
  "finishedAt" TIMESTAMPTZ(3),
  "status" TEXT NOT NULL,
  "created" INTEGER NOT NULL DEFAULT 0,
  "updated" INTEGER NOT NULL DEFAULT 0,
  "unchanged" INTEGER NOT NULL DEFAULT 0,
  "protectedCount" INTEGER NOT NULL DEFAULT 0,
  "errorCode" TEXT,
  CONSTRAINT "KnowledgeImportRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KnowledgeImportRun_status" CHECK ("status" IN ('RUNNING','OK','FAILED'))
);
CREATE INDEX "KnowledgeImportRun_source_startedAt_idx" ON "KnowledgeImportRun"("source", "startedAt");

-- Droits PostgreSQL explicites. Les revisions et le journal d'import sont en ajout seul ; le bot lit seulement (futures commandes).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."KnowledgeEntry", public."KnowledgeSource", public."KnowledgeRelation", public."KnowledgeChunk", public."KnowledgeRevision", public."KnowledgeImportRun" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."KnowledgeEntry" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."KnowledgeSource", public."KnowledgeRelation", public."KnowledgeChunk" TO robrun_app;
    GRANT SELECT, INSERT ON TABLE public."KnowledgeRevision" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."KnowledgeImportRun" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."KnowledgeEntry", public."KnowledgeSource", public."KnowledgeRelation", public."KnowledgeChunk", public."KnowledgeRevision", public."KnowledgeImportRun" FROM robrun_bot;
    GRANT SELECT ON TABLE public."KnowledgeEntry", public."KnowledgeSource", public."KnowledgeRelation", public."KnowledgeChunk", public."KnowledgeRevision", public."KnowledgeImportRun" TO robrun_bot;
  END IF;
END $$;
