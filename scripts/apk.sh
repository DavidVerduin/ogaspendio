#!/usr/bin/env bash
# Compila la APK con la interfaz ya construida (frontend/dist). Necesita Java 21, Node y el SDK de Android: sin ellos, scripts/android.sh scripts/apk.sh …
# Uso: scripts/apk.sh <debug|release> <código de versión> [nombre de versión]. Deja test-results/apk/ogaspendio-<tipo>-<código>.apk
set -euo pipefail
cd "$(dirname "$0")/.."
type="${1:?debug o release}" code="${2:?código}" name="${3:-desarrollo}"
[ -f frontend/dist/frontend/browser/index.html ] || { echo "falta construir la interfaz: npm run build en frontend"; exit 1; }
new=$(find frontend/src shared/src -type f -newer frontend/dist/frontend/browser/index.html | head -1)
[ -z "$new" ] || { echo "la interfaz construida es anterior a $new: npm run build en frontend"; exit 1; }
(cd frontend && npx cap sync android >/dev/null)
(cd android && ./gradlew -q --console=plain ":app:assemble${type^}" -PversionCode="$code" -PversionName="$name")
mkdir -p test-results/apk
if [ "$type" = debug ]; then # con la de pruebas va la aplicación que ayuda a probarla
  (cd android && ./gradlew -q --console=plain :ayudante:assembleDebug)
  cp android/ayudante/build/outputs/apk/debug/ayudante-debug.apk test-results/apk/ayudante.apk
fi
out="test-results/apk/ogaspendio-$type-$code.apk"
cp "$(find "android/app/build/outputs/apk/$type" -name '*.apk' | head -1)" "$out"
echo "$out"
