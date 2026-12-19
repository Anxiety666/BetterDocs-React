-- Phase 13.5.1 : durcissement d'IDENTITY (additif ; la migration 20270401090000 reste inchangée).

-- 1. Le bot ne lit QUE les colonnes d'apparence (couleur d'accent, cadre, bannière) : jamais la présentation, les préférences ni la version.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'robrun_bot') THEN
    REVOKE ALL ON TABLE public."IdentityProfile" FROM robrun_bot;
    GRANT SELECT ("userId", "bannerKey", "frameKey", "accentKey") ON TABLE public."IdentityProfile" TO robrun_bot;
  END IF;
END $$;

-- 2. Clé étrangère vers User. Compatible avec le cycle de vie des membres : un User n'est jamais supprimé (départ = inGuild faux ;
--    effacement RGPD = anonymisation + suppression de la ligne d'identité par robrun_privacy_anonymize_p135). CASCADE couvre le reste.
--    Les éventuelles lignes orphelines (aucune n'est possible par le code) n'ont aucun propriétaire : elles sont retirées avant la contrainte.
DELETE FROM "IdentityProfile" WHERE "userId" NOT IN (SELECT "id" FROM "User");
ALTER TABLE "IdentityProfile" ADD CONSTRAINT "IdentityProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
