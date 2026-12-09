#!/usr/bin/env sh
# Compare les routes API/pages du CODE SOURCE à celles de l'IMAGE Docker construite (et non au seul dépôt).
# Usage : sh scripts/check-image-routes.sh <image> [dossier-source-de-l-app-web]
# Échoue si une route du source est absente de l'image (ex. exclue par .dockerignore) : cause du 404 de la 10.7.
set -eu
IMG="${1:?image requise}"
SRC="${2:-apps/web/src/app}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
# Routes du source : chemin relatif de chaque route.ts / page.tsx
(cd "$SRC" && find . \( -name 'route.ts' -o -name 'page.tsx' \) | sed 's|^\./||' | sort) > "$tmp/src.txt"
# Routes de l'image : fichiers source copiés ET sorties compilées par « next build »
docker run --rm --entrypoint sh "$IMG" -c 'cd /app/apps/web/src/app && find . \( -name "route.ts" -o -name "page.tsx" \) | sed "s|^\./||" | sort' > "$tmp/img-src.txt"
docker run --rm --entrypoint sh "$IMG" -c 'cd /app/apps/web/.next/server/app && find . \( -name "route.js" -o -name "page.js" \) | sed "s|^\./||" | sort' > "$tmp/img-built.txt"
missing_src="$(comm -23 "$tmp/src.txt" "$tmp/img-src.txt")"
# Compilé : chaque route.ts du source doit avoir son route.js (page.tsx : page.js), mêmes chemins (groupes inclus).
missing_built=""
while IFS= read -r f; do
  base="$(printf '%s' "$f" | sed -E 's|\.tsx?$||')"
  built="$base.js"
  grep -qxF "$built" "$tmp/img-built.txt" || missing_built="$missing_built
$f"
done < "$tmp/src.txt"
n="$(wc -l < "$tmp/src.txt")"
if [ -n "$missing_src$missing_built" ]; then
  echo "ERREUR : routes du code source absentes de l'image $IMG :"
  printf '%s\n%s\n' "$missing_src" "$missing_built" | sed '/^$/d' | sort -u
  exit 1
fi
echo "OK : les $n routes/pages du source sont présentes dans l'image $IMG (source et build)."
