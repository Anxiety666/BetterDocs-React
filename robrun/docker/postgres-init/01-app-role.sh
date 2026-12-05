#!/bin/sh
# Exécuté UNE SEULE FOIS par l'image officielle PostgreSQL, à la première création du volume.
# Crée le rôle d'exécution restreint `robrun_app` utilisé par le site et le bot :
#  - lecture/écriture des données (SELECT, INSERT, UPDATE, DELETE), mais ni création/suppression de tables,
#    ni TRUNCATE, ni modification du schéma ;
#  - sur le journal d'audit : SELECT et INSERT uniquement (appliqué par la migration « hardening ») ;
#  - sur l'historique des migrations : aucun droit.
# Le propriétaire (POSTGRES_USER) ne sert qu'au service `migrate`.
set -eu
: "${POSTGRES_APP_PASSWORD:?POSTGRES_APP_PASSWORD est requis}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$POSTGRES_APP_PASSWORD" -v owner="$POSTGRES_USER" -v dbname="$POSTGRES_DB" <<'SQL'
CREATE ROLE robrun_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
GRANT CONNECT ON DATABASE :"dbname" TO robrun_app;
GRANT USAGE ON SCHEMA public TO robrun_app;
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO robrun_app;
SQL
