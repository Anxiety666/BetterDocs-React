#!/bin/sh
# Service Railway « migrate » : seul service qui connaît les identifiants du PROPRIÉTAIRE de la base.
#  1. applique les migrations Prisma (prisma migrate deploy) ;
#  2. crée / remet en état le rôle restreint `robrun_app` (même script idempotent que Docker Compose / VPS) ;
#  3. vérifie que ce rôle se connecte et n'a bien aucun droit sur l'historique des migrations.
# Variables : DATABASE_URL (propriétaire, réseau privé), POSTGRES_APP_PASSWORD (mot de passe du rôle restreint).
set -eu
: "${DATABASE_URL:?DATABASE_URL est requise (URL privée du service PostgreSQL, propriétaire)}"
: "${POSTGRES_APP_PASSWORD:?POSTGRES_APP_PASSWORD est requis}"

# Le mot de passe du rôle restreint est copié dans l'URL du site et du bot : caractères sûrs uniquement, longueur suffisante.
case "$POSTGRES_APP_PASSWORD" in
  *[!A-Za-z0-9_-]*) echo "POSTGRES_APP_PASSWORD : uniquement lettres, chiffres, « _ » et « - » (générez-le avec : openssl rand -hex 24)"; exit 2 ;;
esac
[ "${#POSTGRES_APP_PASSWORD}" -ge 24 ] || { echo "POSTGRES_APP_PASSWORD : 24 caractères au minimum"; exit 2; }
case "$POSTGRES_APP_PASSWORD" in
  *change-me*|*changeme*) echo "POSTGRES_APP_PASSWORD : valeur d'exemple refusée"; exit 2 ;;
esac

eval "$(node railway/parse-db-url.mjs)"
[ "$POSTGRES_APP_PASSWORD" != "$PGPASSWORD" ] || { echo "POSTGRES_APP_PASSWORD ne doit pas être celui du propriétaire de la base"; exit 2; }
export POSTGRES_USER="$PGUSER" POSTGRES_DB="$PGDATABASE"

echo "== 1/3 Migrations Prisma (propriétaire, réseau privé : $PGHOST) =="
npm run db:migrate:deploy

echo "== 2/3 Rôle PostgreSQL restreint robrun_app =="
sh docker/postgres-init/01-app-role.sh

echo "== 3/3 Contrôle du rôle restreint =="
APP="env PGUSER=robrun_app PGPASSWORD=$POSTGRES_APP_PASSWORD psql -v ON_ERROR_STOP=1 --no-psqlrc -Atq"
$APP -c 'SELECT count(*) FROM "User"' > /dev/null
if $APP -c 'SELECT 1 FROM _prisma_migrations LIMIT 1' > /dev/null 2>&1; then echo "ERREUR : robrun_app peut lire _prisma_migrations"; exit 1; fi
if $APP -c 'CREATE TABLE zz_refuse (a int)' > /dev/null 2>&1; then echo "ERREUR : robrun_app peut créer des tables"; exit 1; fi
echo "OK : migrations appliquées, robrun_app configuré (connexion, DML seul, aucun DDL, _prisma_migrations inaccessible)."
