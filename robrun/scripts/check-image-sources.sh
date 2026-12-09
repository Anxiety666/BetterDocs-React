#!/usr/bin/env sh
# Compare les fichiers source (apps/*/src, packages/*/src) du dépôt à ceux de l'IMAGE Docker construite.
# Usage : sh scripts/check-image-sources.sh <image> [dossier-app-dans-l-image, défaut /app]
# Échoue si un fichier source manque dans l'image (ex. exclu par .dockerignore) — contrôle utile pour l'image du bot (tsx, sans build).
set -eu
IMG="${1:?image requise}"; APP="${2:-/app}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
find apps/bot/src packages/core/src packages/db/src -type f 2>/dev/null | sort > "$tmp/src.txt"
docker run --rm --entrypoint sh "$IMG" -c "cd $APP && find apps/bot/src packages/core/src packages/db/src -type f 2>/dev/null | sort" > "$tmp/img.txt"
missing="$(comm -23 "$tmp/src.txt" "$tmp/img.txt")"
if [ -n "$missing" ]; then echo "ERREUR : fichiers source absents de l'image $IMG :"; echo "$missing"; exit 1; fi
echo "OK : les $(wc -l < "$tmp/src.txt") fichiers source du bot et du coeur sont présents dans l'image $IMG."
