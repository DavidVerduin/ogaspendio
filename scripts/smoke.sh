#!/usr/bin/env bash
# Prueba la imagen tal como se despliega (compose, sistema de ficheros de solo lectura). Uso: scripts/smoke.sh <imagen>
set -euo pipefail
cd "$(dirname "$0")/.."
export OGA_IMAGE="${1:?imagen}" OGA_NAME=ogaspendio-humo OGA_PORT=4499 OGA_VOLUME=ogaspendio-humo-data OGA_ADMIN_PASSWORD=admin-pass-1 COMPOSE_PROJECT_NAME=ogaspendio-humo
B=http://127.0.0.1:$OGA_PORT; jar=$(mktemp)
end() { local c=$?; [ $c = 0 ] || docker logs "$OGA_NAME" 2>&1 | tail -30; docker compose down -v >/dev/null 2>&1; rm -f "$jar"; exit $c; }
trap end EXIT
docker compose up -d --no-build
req() { curl -sSf --retry 0 -b "$jar" -c "$jar" -H 'content-type: application/json' "$@"; }
ready() { for _ in $(seq 40); do curl -sf "$B/api/health" >/dev/null && return; sleep .5; done; echo "no arranca"; return 1; }
ready
has() { local t=$1; shift; local out; out=$(req "$@"); [[ $out == *"$t"* ]] || { echo "falta $t en: ${out:0:300}"; return 1; }; }
has '<app-root>' "$B/"
has '"username":"humo"' -d '{"username":"humo","password":"password-1"}' "$B/api/auth/register"
has cat-ocio -d '{"v":2,"device":"humohumo","cursor":null,"groups":[]}' "$B/api/sync" # escribe y lee datos
docker compose restart >/dev/null; ready
has '"username":"humo"' "$B/api/auth/session" # los datos sobreviven a un reinicio
[ "$(docker inspect -f '{{.Config.User}}' "$OGA_NAME")" = node ]
echo "imagen correcta"
