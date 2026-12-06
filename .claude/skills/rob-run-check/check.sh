#!/usr/bin/env bash
# Vérification complète de ROB RUN (hors CI) — bases de test ISOLÉES uniquement.
# Chaque étape est exécutée même si la précédente échoue ; le script termine par un tableau « RESULTAT|étape|statut|détail ».
# Aucune donnée réelle : les bases créées (robrun_check_test, robrun_check_approle_test) contiennent « test » dans leur nom
# et sont recréées à chaque exécution ; l'URL d'administration PostgreSQL doit pointer vers une instance LOCALE de développement.
set -u
ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$ROOT/robrun" || exit 2
LOG="$(mktemp -d)"
RESULTS=()

PG_ADMIN_URL="${CHECK_PG_ADMIN_URL:-postgresql://robrun:robrun_dev@localhost:5432/postgres}"
APP_PASSWORD="${CHECK_APP_PASSWORD:-robrun_app_dev}"
DB_MAIN="robrun_check_test"
DB_ROLE="robrun_check_approle_test"
USER_PW="$(node -e "const u=new URL(process.argv[1]);console.log(decodeURIComponent(u.password))" "$PG_ADMIN_URL")"
USER_NAME="$(node -e "const u=new URL(process.argv[1]);console.log(decodeURIComponent(u.username))" "$PG_ADMIN_URL")"
HOST_PORT="$(node -e "const u=new URL(process.argv[1]);console.log(u.host)" "$PG_ADMIN_URL")"
BASE_URL="postgresql://${USER_NAME}:${USER_PW}@${HOST_PORT}"
export TEST_DATABASE_URL="${BASE_URL}/${DB_MAIN}"
APP_URL="postgresql://robrun_app:${APP_PASSWORD}@${HOST_PORT}/${DB_ROLE}"

record() { RESULTS+=("RESULTAT|$1|$2|$3"); printf '%s %s — %s\n' "$2" "$1" "$3"; }
step() { # step <nom> <commande...> : journal dans $LOG/<nom>.log
  local name="$1"; shift
  if "$@" >"$LOG/$name.log" 2>&1; then record "$name" OK "$(tail -n 1 "$LOG/$name.log" | cut -c1-120)"; return 0
  else record "$name" ECHEC "voir $LOG/$name.log : $(tail -n 3 "$LOG/$name.log" | tr '\n' ' ' | cut -c1-200)"; return 1; fi
}

# --- Garde-fous : jamais de base dont le nom ne contient pas « test »
case "$DB_MAIN$DB_ROLE" in *test*test*) ;; *) echo "Refus : noms de bases de test invalides"; exit 2 ;; esac
case "$HOST_PORT" in localhost*|127.0.0.1*|\[::1\]*) ;; *) echo "Refus : l'instance PostgreSQL doit être locale ($HOST_PORT)"; exit 2 ;; esac

# --- 1-3. Qualité statique
step prettier npm run format:check
step eslint npm run lint
step typescript npm run typecheck

# --- 4. Bases de test isolées (recréées)
prep_db() {
  psql "$PG_ADMIN_URL" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS $DB_MAIN WITH (FORCE)" -c "CREATE DATABASE $DB_MAIN" \
    -c "DROP DATABASE IF EXISTS $DB_ROLE WITH (FORCE)" -c "CREATE DATABASE $DB_ROLE" &&
  PGPASSWORD="$USER_PW" POSTGRES_USER="$USER_NAME" POSTGRES_DB="$DB_ROLE" POSTGRES_APP_PASSWORD="$APP_PASSWORD" PGHOST="${HOST_PORT%%:*}" PGPORT="${HOST_PORT##*:}" \
    sh docker/postgres-init/01-app-role.sh && echo "bases de test prêtes"
}
if step bases-de-test prep_db; then
  # --- 5. Tests complets (PostgreSQL réel + faux Discord en mémoire)
  step tests npm test
  # --- 6. Tests du site sous le rôle PostgreSQL restreint (base distincte)
  TEST_DATABASE_URL="${BASE_URL}/${DB_ROLE}" TEST_APP_DATABASE_URL="$APP_URL" step tests-role-restreint npx vitest run apps/web
  # --- 7. Migrations : application sur base vierge, état, dérive par rapport au schéma, immuabilité des migrations commitées
  migrations() {
    local mdir=packages/db/prisma/migrations
    DATABASE_URL="${BASE_URL}/${DB_MAIN}" npm run db:migrate:status 2>&1 | tail -n 3 &&
    (cd packages/db && DATABASE_URL="${BASE_URL}/${DB_MAIN}" npx prisma migrate diff --from-url "${BASE_URL}/${DB_MAIN}" --to-schema-datamodel prisma/schema.prisma --exit-code) &&
    { changed="$(git diff --name-only HEAD -- "$mdir"; git diff --name-only --cached -- "$mdir")"
      # une migration déjà dans HEAD ne doit être ni modifiée ni supprimée (les nouvelles sont autorisées)
      mod="$(git diff --name-status HEAD -- "$mdir" | grep -E '^(M|D|R)' || true)"
      [ -z "$mod" ] || { echo "Migration commitée modifiée : $mod"; return 1; }; } &&
    [ "$(ls "$mdir" | grep -v toml | sort | uniq -d | wc -l)" = 0 ] && echo "migrations cohérentes, aucune dérive, aucune migration commitée modifiée"
  }
  step migrations migrations
else
  record tests SAUTE "bases de test indisponibles (PostgreSQL local démarré ? pg_ctlcluster 16 main start)"
  record tests-role-restreint SAUTE "bases de test indisponibles"
  record migrations SAUTE "bases de test indisponibles"
fi

# --- 8. Build de production (détecte les imports serveur dans un composant client)
step build npm run build
# --- 9. Audit des dépendances de production
step audit npm audit --omit=dev --audit-level=high

# --- 10. Recherche de secrets (fichiers suivis + non suivis non ignorés ; sans les dépendances)
secrets() {
  cd "$ROOT" || return 2
  local files; files="$(git ls-files -co --exclude-standard | grep -vE '(^|/)(node_modules|package-lock\.json)' | grep -vE '\.(png|jpg|jpeg|webp|gif|ico)$')"
  local bad=0
  # fichiers d'environnement réels versionnés ou prêts à l'être
  if echo "$files" | grep -E '(^|/)\.env(\..+)?$' | grep -vE '\.env\.example$'; then echo "Fichier .env réel présent dans l'arbre suivi"; bad=1; fi
  # motifs de secrets courants (clés privées, jetons Discord/GitHub/AWS/Stripe/Slack)
  local re='-----BEGIN [A-Z ]*PRIVATE KEY-----|[MNO][A-Za-z0-9_-]{23,27}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|sk_live_[0-9A-Za-z]{16,}|xox[baprs]-[0-9A-Za-z-]{10,}'
  if echo "$files" | xargs -d '\n' grep -InE "$re" 2>/dev/null | grep -v '^\.claude/skills/claude-automation-recommender'; then echo "Motif de secret détecté (valeurs masquées ci-dessus à relire)"; bad=1; fi
  [ "$bad" = 0 ] && echo "aucun secret détecté ($(echo "$files" | wc -l) fichiers analysés)"
  return $bad
}
step secrets secrets

# --- 11. Configuration Docker : Compose validé avec des valeurs FACTICES ; images construites seulement si le démon est disponible
docker_cfg() {
  local env="$LOG/compose.env"
  cd "$ROOT/robrun" || return 2
  cat >"$env" <<'EOF'
POSTGRES_PASSWORD=check_pg_password_test
POSTGRES_APP_PASSWORD=check_app_password_test
DISCORD_BOT_TOKEN=check-token-factice
DISCORD_CLIENT_ID=100000000000000001
DISCORD_CLIENT_SECRET=check-secret-factice
DISCORD_GUILD_ID=100000000000000002
ADMIN_DISCORD_USER_IDS=100000000000000003,100000000000000004
SESSION_SECRET=check-session-secret-factice-0123456789abcdef0123456789abcdef
SITE_URL=http://localhost:3000
DISCORD_REDIRECT_URI=http://localhost:3000/api/auth/callback
EOF
  docker compose --env-file "$env" config -q && echo "docker-compose.yml valide (valeurs factices)"
}
if command -v docker >/dev/null 2>&1; then
  step docker-compose docker_cfg
  if docker info >/dev/null 2>&1; then record docker-images SAUTE "construction des images : réservée à la CI (job « docker ») ; lancez-la à la main si besoin"
  else record docker-images SAUTE "démon Docker indisponible dans cet environnement (validé par la CI)"; fi
else record docker-compose SAUTE "docker absent"; fi

echo; echo "=== TABLEAU ==="; printf '%s\n' "${RESULTS[@]}"; echo "Journaux : $LOG"
printf '%s\n' "${RESULTS[@]}" | grep -q '|ECHEC|' && exit 1 || exit 0
