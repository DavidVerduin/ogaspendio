#!/usr/bin/env bash
# Todo lo que exige el CI, en local. Uso: scripts/check.sh [filtro e2e]
set -euo pipefail
cd "$(dirname "$0")/.."
run() { local out; if ! out=$("$@" 2>&1); then echo "$out" | grep -vE '^ok |^  (---|\.\.\.|duration|type)' | tail -70; echo "FALLA: $*"; exit 1; fi; echo "$out" | grep -E '^# pass|passed|all files|WARNING|^OK' || true; }
run python3 -m unittest discover -s scripts/test
run scripts/dev.sh shared npm test
run scripts/dev.sh backend sh -c 'npm run lint && npm test'
run scripts/dev.sh frontend npm run build
run scripts/dev.sh frontend npm run e2e -- "$@"
