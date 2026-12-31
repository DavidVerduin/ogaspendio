#!/usr/bin/env bash
# Comprueba la APK final y la publica como versión de GitHub. Lo usa el CI al fusionar. Uso: scripts/publicar-apk.sh <apk>, o --ultima para saber el número de la última publicada
# No publica si no va firmada con la clave de siempre (android/firma.sha256) o si su número no es mayor que el de la última: Android rechazaría instalarla encima.
set -euo pipefail
cd "$(dirname "$0")/.."
published() { gh release list --exclude-drafts --limit 50 --json tagName -q '[.[].tagName | select(startswith("apk-")) | ltrimstr("apk-") | tonumber] | max // 0'; }
[ "${1:-}" != --ultima ] || { published; exit; }
apk="${1:?apk}"; last=$(published); tools=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -1)
info=$("$tools/aapt2" dump badging "$apk")
code=$(grep -oP "versionCode='\K\d+" <<<"$info"); name=$(grep -oP "versionName='\K[^']+" <<<"$info" | head -1)
signer=$("$tools/apksigner" verify --print-certs "$apk" | grep -oP 'certificate SHA-256 digest: \K[0-9a-f]+') || { echo "la APK no está firmada"; exit 1; }
[ "$signer" = "$(cat android/firma.sha256)" ] || { echo "la APK va firmada con otra clave"; exit 1; }
grep -q application-debuggable <<<"$info" && { echo "la APK es de pruebas"; exit 1; }
[ "$code" -gt "$last" ] || { echo "la versión $code no es mayor que la última, $last"; exit 1; }
echo "APK correcta: versión $name, código $code"
cp "$apk" "${TMPDIR:-/tmp}/ogaspendio.apk"
# Si GitHub falla a medias deja la versión en borrador: se borra y se repite.
for wait in 10 30 0; do
  gh release create "apk-$code" "${TMPDIR:-/tmp}/ogaspendio.apk" --target "$(git rev-parse HEAD)" --title "Versión $name" --notes "APK de Android. Se instala encima de la anterior y conserva los datos." && exit 0
  gh release delete "apk-$code" --yes 2>/dev/null || true; sleep "$wait"
done
exit 1
