-- Phase 9 — centre d'automatisation. Migration ADDITIVE : cinq tables, aucune donnée existante modifiée, rien n'est activé
-- (aucune ligne de configuration : toutes les automatisations sont éteintes tant qu'un administrateur ne les a pas configurées).

CREATE TABLE "AutomationConfig" (
  "key" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "enabledSince" TIMESTAMPTZ(3),
  "channelId" TEXT,
  "roleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "params" JSONB NOT NULL DEFAULT '{}',
  "updatedBy" TEXT,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AutomationConfig_pkey" PRIMARY KEY ("key"),
  CONSTRAINT "AutomationConfig_key" CHECK ("key" ~ '^[a-z_]{3,40}$'),
  CONSTRAINT "AutomationConfig_channel" CHECK ("channelId" IS NULL OR "channelId" ~ '^[0-9]{17,20}$'),
  -- On ne peut pas activer une automatisation sans salon choisi.
  CONSTRAINT "AutomationConfig_enabled_channel" CHECK (NOT "enabled" OR "channelId" IS NOT NULL),
  CONSTRAINT "AutomationConfig_roles" CHECK (cardinality("roleIds") <= 25)
);

CREATE TABLE "AutomationRun" (
  "id" TEXT NOT NULL,
  "automationKey" TEXT NOT NULL,
  "runKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "scheduledFor" TIMESTAMPTZ(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedUntil" TIMESTAMPTZ(3),
  "messageId" TEXT,
  "nonce" TEXT NOT NULL,
  "summary" JSONB,
  "sentAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AutomationRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AutomationRun_kind" CHECK ("kind" IN ('SCHEDULED', 'TEST')),
  CONSTRAINT "AutomationRun_status" CHECK ("status" IN ('PENDING', 'SENT', 'SKIPPED', 'FAILED'))
);
CREATE UNIQUE INDEX "AutomationRun_runKey_key" ON "AutomationRun"("runKey");
CREATE UNIQUE INDEX "AutomationRun_nonce_key" ON "AutomationRun"("nonce");
CREATE INDEX "AutomationRun_status_nextAttemptAt_idx" ON "AutomationRun"("status", "nextAttemptAt");
CREATE INDEX "AutomationRun_automationKey_createdAt_idx" ON "AutomationRun"("automationKey", "createdAt");

CREATE TABLE "AutomationItemMark" (
  "automationKey" TEXT NOT NULL,
  "itemKey" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AutomationItemMark_pkey" PRIMARY KEY ("automationKey", "itemKey")
);
CREATE INDEX "AutomationItemMark_createdAt_idx" ON "AutomationItemMark"("createdAt");

CREATE TABLE "TechnicalIncident" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMPTZ(3),
  "occurrences" INTEGER NOT NULL DEFAULT 1,
  "detail" TEXT,
  "announcedAt" TIMESTAMPTZ(3),
  CONSTRAINT "TechnicalIncident_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TechnicalIncident_status" CHECK ("status" IN ('OPEN', 'RESOLVED')),
  CONSTRAINT "TechnicalIncident_kind" CHECK ("kind" ~ '^[a-z_]{3,40}$')
);
CREATE INDEX "TechnicalIncident_kind_status_idx" ON "TechnicalIncident"("kind", "status");
CREATE INDEX "TechnicalIncident_openedAt_idx" ON "TechnicalIncident"("openedAt");
-- Un seul incident ouvert par nature : deux détections simultanées ne créent pas deux incidents.
CREATE UNIQUE INDEX "TechnicalIncident_one_open" ON "TechnicalIncident"("kind") WHERE "status" = 'OPEN';

CREATE TABLE "ContributionGoal" (
  "id" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "roleId" TEXT,
  "period" TEXT NOT NULL,
  "targetAmount" DECIMAL(24,0) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdBy" TEXT,
  "updatedBy" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ContributionGoal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ContributionGoal_scope" CHECK (("scope" = 'ROLE' AND "roleId" ~ '^[0-9]{17,20}$') OR ("scope" = 'COLLECTIVE' AND "roleId" IS NULL)),
  CONSTRAINT "ContributionGoal_period" CHECK ("period" IN ('WEEK', 'MONTH', 'SESSION')),
  CONSTRAINT "ContributionGoal_target" CHECK ("targetAmount" >= 1 AND "targetAmount" <= 1000000000000000)
);
CREATE INDEX "ContributionGoal_active_idx" ON "ContributionGoal"("active");
-- Un seul objectif actif par rôle (ou collectif) et par période.
CREATE UNIQUE INDEX "ContributionGoal_one_active" ON "ContributionGoal"("scope", COALESCE("roleId", ''), "period") WHERE "active";

-- ---------------------------------------------------------------------------------------------------------------- garde-fous
-- Exécutions : identité immuable ; message et date d'envoi écrits une seule fois, ensemble, avec l'état « envoyé » ; suppression
-- seulement des exécutions terminées de plus de 90 jours (conservation limitée, aucune donnée personnelle dans la ligne).
CREATE FUNCTION "AutomationRun_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" IN ('PENDING') OR OLD."createdAt" > now() - interval '90 days' THEN
      RAISE EXCEPTION 'Une exécution ne se supprime qu''après 90 jours, une fois terminée' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."messageId" IS NOT NULL OR NEW."sentAt" IS NOT NULL OR NEW."status" = 'SENT' THEN
      RAISE EXCEPTION 'Une exécution naît sans message ni date d''envoi' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."automationKey" IS DISTINCT FROM OLD."automationKey" OR NEW."runKey" IS DISTINCT FROM OLD."runKey"
     OR NEW."kind" IS DISTINCT FROM OLD."kind" OR NEW."scheduledFor" IS DISTINCT FROM OLD."scheduledFor"
     OR NEW."nonce" IS DISTINCT FROM OLD."nonce" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'Seul l''état d''une exécution peut changer' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" = 'SENT' AND (NEW."status" IS DISTINCT FROM 'SENT' OR NEW."messageId" IS DISTINCT FROM OLD."messageId"
     OR NEW."sentAt" IS DISTINCT FROM OLD."sentAt") THEN
    RAISE EXCEPTION 'Une exécution envoyée ne peut plus être rejouée ni modifiée' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" IS DISTINCT FROM 'SENT' THEN
    IF NEW."status" = 'SENT' AND (NEW."messageId" IS NULL OR NEW."sentAt" IS NULL) THEN
      RAISE EXCEPTION 'Une exécution envoyée porte son message et sa date d''envoi' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW."status" IS DISTINCT FROM 'SENT' AND (NEW."messageId" IS NOT NULL OR NEW."sentAt" IS NOT NULL) THEN
      RAISE EXCEPTION 'Un message ne s''enregistre que sur une exécution envoyée' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "AutomationRun_guard" BEFORE INSERT OR UPDATE OR DELETE ON "AutomationRun" FOR EACH ROW EXECUTE FUNCTION "AutomationRun_guard"();

-- Éléments signalés : ajout seul ; suppression après 180 jours, ou par la fonction d'effacement RGPD.
CREATE FUNCTION "AutomationItemMark_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user = 'robrun_privacy' OR OLD."createdAt" <= now() - interval '180 days' THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Un élément signalé ne se supprime qu''après 180 jours' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RAISE EXCEPTION 'Un élément signalé ne se modifie pas' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER "AutomationItemMark_guard" BEFORE UPDATE OR DELETE ON "AutomationItemMark" FOR EACH ROW EXECUTE FUNCTION "AutomationItemMark_guard"();

-- Incidents : nature et ouverture immuables ; suppression seulement des incidents résolus de plus de 180 jours.
CREATE FUNCTION "TechnicalIncident_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'RESOLVED' AND OLD."openedAt" <= now() - interval '180 days' THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Un incident ne se supprime qu''une fois résolu et après 180 jours' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."kind" IS DISTINCT FROM OLD."kind" OR NEW."openedAt" IS DISTINCT FROM OLD."openedAt" THEN
    RAISE EXCEPTION 'La nature et l''ouverture d''un incident ne changent pas' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" = 'RESOLVED' AND NEW."status" IS DISTINCT FROM 'RESOLVED' THEN
    RAISE EXCEPTION 'Un incident résolu ne se rouvre pas (un nouvel incident est créé)' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "TechnicalIncident_guard" BEFORE UPDATE OR DELETE ON "TechnicalIncident" FOR EACH ROW EXECUTE FUNCTION "TechnicalIncident_guard"();

-- Objectifs : jamais supprimés (désactivés) ; le rôle visé, la portée et la période sont immuables (on crée un autre objectif).
CREATE FUNCTION "ContributionGoal_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Un objectif ne se supprime pas : désactivez-le' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW."scope" IS DISTINCT FROM OLD."scope" OR NEW."roleId" IS DISTINCT FROM OLD."roleId" OR NEW."period" IS DISTINCT FROM OLD."period"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'La portée, le rôle et la période d''un objectif ne changent pas' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ContributionGoal_guard" BEFORE UPDATE OR DELETE ON "ContributionGoal" FOR EACH ROW EXECUTE FUNCTION "ContributionGoal_guard"();

-- ------------------------------------------------------------------------------------------------------------------- droits
-- Le site configure, teste et relance ; le bot exécute (lit la configuration, crée et fait avancer les exécutions, purge ses anciennes lignes).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."AutomationConfig", public."AutomationRun", public."AutomationItemMark", public."TechnicalIncident", public."ContributionGoal" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AutomationConfig" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."AutomationRun" TO robrun_app;
    GRANT SELECT, INSERT ON TABLE public."AutomationItemMark" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."TechnicalIncident" TO robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."ContributionGoal" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."AutomationConfig", public."AutomationRun", public."AutomationItemMark", public."TechnicalIncident", public."ContributionGoal" FROM robrun_bot;
    GRANT SELECT ON TABLE public."AutomationConfig" TO robrun_bot;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."AutomationRun" TO robrun_bot;
    GRANT SELECT, INSERT, DELETE ON TABLE public."AutomationItemMark" TO robrun_bot;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."TechnicalIncident" TO robrun_bot;
    GRANT SELECT ON TABLE public."ContributionGoal" TO robrun_bot;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, UPDATE ON TABLE public."AutomationConfig", public."ContributionGoal" TO robrun_privacy;
    GRANT SELECT, DELETE ON TABLE public."AutomationItemMark" TO robrun_privacy;
  END IF;
END $$;

-- ------------------------------------------------------------------------------------------------------------------- RGPD
-- À l'effacement d'un membre : ses éléments signalés sont supprimés ; son nom comme auteur d'un réglage ou d'un objectif est remplacé.
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p83";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_label text;
  v_names text[] := ARRAY[]::text[];
  v_nm text;
  v_u public."User"%ROWTYPE;
  v_n bigint;
  v_m bigint;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_u FROM public."User" WHERE "discordId" = p_subject;
  IF FOUND THEN
    FOREACH v_nm IN ARRAY ARRAY[v_u."username", v_u."globalName", v_u."robPseudo"] LOOP
      IF v_nm IS NOT NULL AND btrim(v_nm) <> '' THEN v_names := v_names || btrim(v_nm); END IF;
    END LOOP;
  END IF;

  v_res := public.robrun_privacy_anonymize_p83(p_subject, p_scrub);
  v_label := 'Ancien membre #' || substr(v_res->>'pseudonym', 6, 4);
  DELETE FROM public."AutomationItemMark" WHERE "itemKey" LIKE '%:' || p_subject;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE public."AutomationConfig" SET "updatedBy" = v_label
    WHERE "updatedBy" = p_subject OR (cardinality(v_names) > 0 AND "updatedBy" = ANY (v_names));
  GET DIAGNOSTICS v_m = ROW_COUNT;
  v_n := v_n + v_m;
  UPDATE public."ContributionGoal" SET
    "createdBy" = CASE WHEN "createdBy" = p_subject OR (cardinality(v_names) > 0 AND "createdBy" = ANY (v_names)) THEN v_label ELSE "createdBy" END,
    "updatedBy" = CASE WHEN "updatedBy" = p_subject OR (cardinality(v_names) > 0 AND "updatedBy" = ANY (v_names)) THEN v_label ELSE "updatedBy" END
    WHERE "createdBy" = p_subject OR "updatedBy" = p_subject
       OR (cardinality(v_names) > 0 AND ("createdBy" = ANY (v_names) OR "updatedBy" = ANY (v_names)));
  GET DIAGNOSTICS v_m = ROW_COUNT;
  v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('Automation', v_n + v_m));
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p83"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p83"(text, boolean) FROM PUBLIC;
