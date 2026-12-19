-- Phase 13.5 : identité des membres (additif ; aucune donnée existante modifiée, aucun déblocage stocké :
-- les cosmétiques débloqués sont DÉRIVÉS des accomplissements existants, donc rétroactifs et sans effet sur l'expérience).

CREATE TABLE "IdentityProfile" (
    "userId" TEXT NOT NULL,
    "bannerKey" TEXT,
    "frameKey" TEXT,
    "accentKey" TEXT,
    "bio" TEXT NOT NULL DEFAULT '',
    "prefs" JSONB NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IdentityProfile_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "IdentityCosmeticOverride" (
    "key" TEXT NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IdentityCosmeticOverride_pkey" PRIMARY KEY ("key")
);

ALTER TABLE "IdentityProfile" ADD CONSTRAINT "IdentityProfile_shape" CHECK (
  char_length("bio") <= 200
  AND "version" >= 0
  AND ("bannerKey" IS NULL OR "bannerKey" ~ '^[a-z0-9][a-z0-9-]{0,40}$')
  AND ("frameKey"  IS NULL OR "frameKey"  ~ '^[a-z0-9][a-z0-9-]{0,40}$')
  AND ("accentKey" IS NULL OR "accentKey" ~ '^[a-z0-9][a-z0-9-]{0,40}$')
  AND jsonb_typeof("prefs") = 'object'
  AND length("prefs"::text) <= 4000
);
ALTER TABLE "IdentityCosmeticOverride" ADD CONSTRAINT "IdentityCosmeticOverride_key" CHECK ("key" ~ '^[a-z]{3,12}:[a-z0-9][a-z0-9-]{0,60}$');

-- Droits EXPLICITES par rôle : le site écrit ; le bot lit seulement ; jamais de DELETE par l'application (l'effacement RGPD passe par la fonction gardée).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_app') THEN
    REVOKE ALL ON TABLE public."IdentityProfile", public."IdentityCosmeticOverride" FROM robrun_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE public."IdentityProfile", public."IdentityCosmeticOverride" TO robrun_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."IdentityProfile", public."IdentityCosmeticOverride" FROM robrun_bot;
    GRANT SELECT ON TABLE public."IdentityProfile", public."IdentityCosmeticOverride" TO robrun_bot;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_privacy') THEN
    GRANT SELECT, DELETE ON TABLE public."IdentityProfile" TO robrun_privacy;
  END IF;
END $$;

-- RGPD : l'effacement d'un membre supprime son identité (apparence, présentation, préférences).
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) RENAME TO "robrun_privacy_anonymize_p135";
GRANT CREATE ON SCHEMA public TO robrun_privacy;
CREATE FUNCTION "robrun_privacy_anonymize"(p_subject text, p_scrub boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_res jsonb;
  v_uid text;
  v_n bigint;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Identifiant Discord invalide' USING ERRCODE = '22023';
  END IF;
  SELECT "id" INTO v_uid FROM public."User" WHERE "discordId" = p_subject;
  v_res := public.robrun_privacy_anonymize_p135(p_subject, p_scrub);
  IF v_uid IS NOT NULL THEN
    DELETE FROM public."IdentityProfile" WHERE "userId" = v_uid;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_res := jsonb_set(v_res, '{counts}', (v_res->'counts') || jsonb_build_object('Identite', v_n));
  END IF;
  RETURN v_res;
END $$;
ALTER FUNCTION "robrun_privacy_anonymize"(text, boolean) OWNER TO robrun_privacy;
ALTER FUNCTION "robrun_privacy_anonymize_p135"(text, boolean) OWNER TO robrun_privacy;
REVOKE CREATE ON SCHEMA public FROM robrun_privacy;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize"(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "robrun_privacy_anonymize_p135"(text, boolean) FROM PUBLIC;
