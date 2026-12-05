-- Phase 1.1 — durcissement : limitation de débit partagée + journal d'audit réellement en ajout seul.

-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "windowStart" TIMESTAMPTZ(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key","windowStart")
);

-- CreateIndex
CREATE INDEX "RateLimitBucket_windowStart_idx" ON "RateLimitBucket"("windowStart");

-- Journal d'audit en ajout seul, garanti PAR LA BASE (et pas seulement par l'absence d'API) :
-- toute tentative de modification ou de suppression d'une ligne échoue, quel que soit le rôle PostgreSQL.
CREATE OR REPLACE FUNCTION robrun_audit_log_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Le journal d''audit est en ajout seul (% interdit)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AuditLog_append_only"
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION robrun_audit_log_immutable();

-- Si le rôle d'exécution restreint `robrun_app` existe (voir docker/postgres-init), il n'a de toute façon
-- que SELECT et INSERT sur le journal ; sans ce rôle (développement), cette étape ne fait rien.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE "AuditLog" FROM robrun_app;
    GRANT SELECT, INSERT ON TABLE "AuditLog" TO robrun_app;
    REVOKE ALL ON TABLE "_prisma_migrations" FROM robrun_app;
  END IF;
END
$$;
