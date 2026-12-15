#!/usr/bin/env bash
# Semgrep LOCAL (aucune règle du registre, aucune télémétrie, aucune donnée envoyée). Usage : tools/semgrep.sh [--json] [chemins…]
# Semgrep est installé hors du dépôt : python3 -m venv ~/.venvs/semgrep && ~/.venvs/semgrep/bin/pip install semgrep
set -euo pipefail
cd "$(dirname "$0")/.."
SEMGREP="${SEMGREP_BIN:-$HOME/.venvs/semgrep/bin/semgrep}"
[ -x "$SEMGREP" ] || { echo "semgrep introuvable : $SEMGREP (voir docs/GUIDE-OUTILS-EL-ZOBIUM.md)" >&2; exit 2; }
export SEMGREP_SEND_METRICS=off SEMGREP_ENABLE_VERSION_CHECK=0
FORMAT=()
[ "${1:-}" = "--json" ] && { FORMAT=(--json); shift; }
TARGETS=("$@"); [ ${#TARGETS[@]} -eq 0 ] && TARGETS=(packages/core/src packages/db/src apps/web/src apps/bot/src scripts test-support)
"$SEMGREP" scan --config security/semgrep/robrun.yml --metrics=off --disable-version-check --no-git-ignore "${FORMAT[@]}" --exclude node_modules --exclude .next "${TARGETS[@]}"
