#!/usr/bin/env bash
# Ejecuta un comando con las herramientas de Android en un contenedor: el equipo no necesita nada instalado.
#   scripts/android.sh movil            deja un móvil emulado en marcha (necesita /dev/kvm)
#   scripts/android.sh parar            lo apaga
#   scripts/android.sh <comando …>      por ejemplo: scripts/apk.sh debug 1, o android/pruebas/correr.sh cuenta
set -euo pipefail
cd "$(dirname "$0")/.."
img=ogaspendio-android:dev box=ogaspendio-movil cache="${XDG_CACHE_HOME:-$HOME/.cache}/ogaspendio-android"
docker image inspect "$img" >/dev/null 2>&1 || docker build -t "$img" -f scripts/android.Dockerfile scripts
mkdir -p "$cache"
common=(-u "$(id -u):$(id -g)" -e HOME=/cache -e GRADLE_USER_HOME=/cache/gradle -e ANDROID_USER_HOME=/cache/.android -e JAVA_TOOL_OPTIONS=-Duser.home=/cache -e CI=1 -v "$cache:/cache" -v "$PWD:/repo" -w /repo)
case "${1:?comando}" in
  movil)
    docker rm -f "$box" >/dev/null 2>&1 || true
    docker run -d --init --name "$box" --device /dev/kvm --group-add "$(stat -c %g /dev/kvm)" --memory 4g --cpus 3 "${common[@]}" "$img" sleep infinity >/dev/null
    docker exec "$box" android/pruebas/emulador.sh ;;
  parar) docker rm -f "$box" >/dev/null ;;
  scripts/apk.sh) # aparte y con el móvil en pausa: compilar y emular a la vez pide más memoria de la que suele haber
    on=$(docker ps -q -f "name=^$box\$"); [ -z "$on" ] || { docker pause "$box" >/dev/null; trap 'docker unpause "$box" >/dev/null' EXIT; }
    docker run --rm --init --memory 3g "${common[@]}" "$img" "$@" ;;
  *) if [ -n "$(docker ps -q -f "name=^$box\$")" ]; then exec docker exec "$box" timeout -k 5 "${LIMITE:-1800}" "$@"; else exec docker run --rm --init --memory 4g "${common[@]}" "$img" "$@"; fi ;;
esac
