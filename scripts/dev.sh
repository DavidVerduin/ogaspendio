#!/usr/bin/env bash
# Ejecuta un comando en un contenedor: el host no necesita Node. Uso: scripts/dev.sh <carpeta> <comando...>
# backend y shared usan el Node de producción; frontend, la imagen de Playwright (la misma que el CI).
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; dir="${1:?carpeta}"; shift
case "$dir" in frontend) img=mcr.microsoft.com/playwright:v1.66.0-noble ;; *) img=node:22-bookworm-slim ;; esac
read -ra extra <<<"${DEV_ARGS:-}"
exec docker run --rm --init --ipc=host -u "$(id -u):$(id -g)" -e HOME=/tmp -e CI=1 -e NG_CLI_ANALYTICS=false \
  -v "$root":/repo -w "/repo/$dir" "${extra[@]}" "$img" "$@"
