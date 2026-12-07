#!/bin/sh
# Configure le rôle d'exécution RESTREINT `robrun_app` utilisé par le site et le bot.
#
# IDEMPOTENT et NON DESTRUCTIF : peut être relancé autant de fois que nécessaire, sur une base neuve comme sur une
# installation existante (avant ou après les migrations). Il ne supprime ni ne modifie aucune donnée, aucune table et
# aucun autre rôle ; il crée le rôle s'il manque, puis (ré)applique ses mots de passe et ses droits :
#  - SELECT, INSERT, UPDATE, DELETE sur les tables de l'application (existantes et futures) ;
#  - journal d'audit (« AuditLog ») : SELECT et INSERT uniquement ;
#  - contributions (« Contribution ») : jamais de DELETE ; révisions (« ContributionRevision ») : SELECT et INSERT uniquement ;
#  - historique des migrations (« _prisma_migrations ») : aucun droit ;
#  - ni création/suppression/modification de tables, ni TRUNCATE.
# Le propriétaire (POSTGRES_USER) ne sert qu'au service `migrate`.
#
# Deux usages, même script :
#  1. Automatique, à la première création du volume PostgreSQL (dossier docker-entrypoint-initdb.d).
#  2. Installation existante (le volume existe déjà) :
#       docker compose up -d postgres
#       docker compose run --rm migrate
#       docker compose exec -T postgres sh /docker-entrypoint-initdb.d/01-app-role.sh
#       docker compose up -d
#     Le mot de passe du rôle est celui de POSTGRES_APP_PASSWORD (variable du conteneur, jamais passée en argument).
#
# Variable facultative : APP_ROLE (défaut `robrun_app`) — réservée aux tests automatiques.
set -eu
: "${POSTGRES_APP_PASSWORD:?POSTGRES_APP_PASSWORD est requis (voir .env)}"
: "${POSTGRES_USER:?POSTGRES_USER est requis}"
: "${POSTGRES_DB:?POSTGRES_DB est requis}"
APP_ROLE="${APP_ROLE:-robrun_app}"
export APP_ROLE

psql -v ON_ERROR_STOP=1 --no-psqlrc --quiet --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_password POSTGRES_APP_PASSWORD
\getenv app_role APP_ROLE
\getenv owner POSTGRES_USER
\getenv dbname POSTGRES_DB

-- 1. Le rôle : créé s'il manque, puis toujours remis dans l'état voulu (mot de passe et attributs).
SELECT format('CREATE ROLE %I LOGIN', :'app_role') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_role') \gexec
ALTER ROLE :"app_role" WITH LOGIN PASSWORD :'app_password' NOCREATEDB NOCREATEROLE NOINHERIT;
-- Si un rôle du même nom avait été créé superutilisateur par erreur, on lui retire cet attribut (seul un superutilisateur
-- peut le faire : le propriétaire de l'image PostgreSQL officielle l'est ; sinon cette étape est simplement sautée).
SELECT format('ALTER ROLE %I NOSUPERUSER', :'app_role')
  WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_role' AND rolsuper)
    AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper) \gexec

-- 2. Accès à la base et au schéma (lecture de l'existant, aucune création d'objet).
GRANT CONNECT ON DATABASE :"dbname" TO :"app_role";
GRANT USAGE ON SCHEMA public TO :"app_role";
REVOKE CREATE ON SCHEMA public FROM :"app_role";

-- 3. Données : DML uniquement, sur les tables existantes puis sur celles que les futures migrations créeront.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_role";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_role";

-- 4. Exceptions (uniquement si la table existe déjà : le script peut passer avant les migrations, dont la migration
--    « hardening » applique les mêmes règles ensuite).
SELECT format('REVOKE ALL ON TABLE public."AuditLog" FROM %I; GRANT SELECT, INSERT ON TABLE public."AuditLog" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."AuditLog"') IS NOT NULL \gexec
-- Phase 3 : historique des contributions permanent (jamais de DELETE ; révisions en ajout seul).
SELECT format('REVOKE ALL ON TABLE public."Contribution" FROM %I; GRANT SELECT, INSERT, UPDATE ON TABLE public."Contribution" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."Contribution"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."ContributionRevision" FROM %I; GRANT SELECT, INSERT ON TABLE public."ContributionRevision" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."ContributionRevision"') IS NOT NULL \gexec
-- Phase 5 : trésorerie permanente (jamais de DELETE ; historiques, initialisations et rapprochements en ajout seul).
SELECT format('REVOKE ALL ON TABLE public."TreasuryEntry" FROM %I; GRANT SELECT, INSERT, UPDATE ON TABLE public."TreasuryEntry" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryEntry"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."TreasuryCategory" FROM %I; GRANT SELECT, INSERT, UPDATE ON TABLE public."TreasuryCategory" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryCategory"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."TreasuryEntryRevision" FROM %I; GRANT SELECT, INSERT ON TABLE public."TreasuryEntryRevision" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryEntryRevision"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."TreasuryInitialization" FROM %I; GRANT SELECT, INSERT ON TABLE public."TreasuryInitialization" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryInitialization"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."TreasuryReconciliation" FROM %I; GRANT SELECT, INSERT ON TABLE public."TreasuryReconciliation" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."TreasuryReconciliation"') IS NOT NULL \gexec
-- Phase 6.2 : données personnelles. Historiques en ajout seul ; l'effacement et les purges ne passent QUE par des fonctions gardées.
SELECT format('REVOKE ALL ON TABLE public."PrivacyRequest" FROM %I; GRANT SELECT, INSERT, UPDATE ON TABLE public."PrivacyRequest" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacyRequest"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."PrivacyRequestApproval" FROM %I; GRANT SELECT, INSERT ON TABLE public."PrivacyRequestApproval" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacyRequestApproval"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."PrivacyLog" FROM %I; GRANT SELECT, INSERT ON TABLE public."PrivacyLog" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacyLog"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."PrivacySettings" FROM %I; GRANT SELECT, UPDATE ON TABLE public."PrivacySettings" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacySettings"') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."PrivacyExclusion" FROM %I; GRANT SELECT, DELETE ON TABLE public."PrivacyExclusion" TO %I', :'app_role', :'app_role')
  WHERE to_regclass('public."PrivacyExclusion"') IS NOT NULL \gexec
SELECT format('GRANT EXECUTE ON FUNCTION public."robrun_privacy_erase_member"(text, boolean) TO %I', :'app_role')
  WHERE to_regprocedure('public."robrun_privacy_erase_member"(text, boolean)') IS NOT NULL \gexec
SELECT format('GRANT EXECUTE ON FUNCTION public."robrun_privacy_purge"(text) TO %I', :'app_role')
  WHERE to_regprocedure('public."robrun_privacy_purge"(text)') IS NOT NULL \gexec
SELECT format('REVOKE ALL ON TABLE public."_prisma_migrations" FROM %I', :'app_role')
  WHERE to_regclass('public."_prisma_migrations"') IS NOT NULL \gexec

\echo Rôle PostgreSQL restreint configuré : :app_role (base :dbname). Aucune donnée modifiée.
SQL
