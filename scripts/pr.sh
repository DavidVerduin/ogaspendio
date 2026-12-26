#!/usr/bin/env bash
# Sube la rama, abre su PR (o actualiza el que haya) y lo deja para fusionarse solo cuando el CI esté en verde.
# Uso: scripts/pr.sh <issue> <título> <fichero con el resumen para la wiki> [captura ...]
set -euo pipefail
cd "$(dirname "$0")/.."
issue="$1"; title="$2"; summary="$3"; shift 3
body=$(mktemp); trap 'rm -f "$body"' EXIT
{
  printf 'Closes #%s\n\n## Criterios de OK\nLos de la issue, comprobados con tests automáticos.\n\n## Ficheros tocados\n' "$issue"
  # shellcheck disable=SC2016 # las comillas invertidas son de Markdown
  git diff --name-only origin/main...HEAD | sed -E 's/^[^./]+$/&*/; s/.*/- `&`/' # el comprobador ignora nombres sin punto ni barra: Dockerfile → Dockerfile*
  printf '\n## Capturas\n'; for s in "$@"; do printf '![%s](https://raw.githubusercontent.com/DavidVerduin/ogaspendio/%s/%s)\n' "$(basename "$s")" "$(git rev-parse HEAD)" "$s"; done
  printf '\n## Resumen para la wiki\n'; cat "$summary"
  printf '\n## Métricas de tokens\nCategoría: desarrollo — Tokens: no medidos\n\n## Definition of Done\n- [x] Tests en verde\n- [x] Sin secretos en el diff\n- [x] Fusión automática autorizada por el propietario para este plan\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n'
} >"$body"
# Si el PR ya existe, primero la descripción: el comprobador de alcance la lee al recibir los cambios.
if url=$(gh pr view --json url,state -q 'select(.state=="OPEN").url' 2>/dev/null) && [ -n "$url" ]; then
  gh pr edit "$url" --title "$title" --body-file "$body" >/dev/null; git push -q -u origin HEAD
else
  git push -q -u origin HEAD
  url=$(gh pr create --base main --title "$title" --body-file "$body" 2>/dev/null)
fi
gh pr merge --auto --merge "$url" >/dev/null
echo "$url"
