#!/usr/bin/env bash
# Pruebas en el móvil conectado. Antes: scripts/apk.sh debug 1 y scripts/apk.sh debug 2. Uso: android/pruebas/correr.sh [parte del nombre del fichero] [condición]
set -uo pipefail
cd "$(dirname "$0")/../.." || exit
mkdir -p test-results/android
rm -f test-results/android/fallo-*.png
adb logcat -G 16M || true; adb logcat -c || true # con el tamaño de serie, al terminar ya no queda nada de las primeras pruebas
node --disable-warning=ExperimentalWarning --test --test-concurrency=1 --test-timeout=900000 --test-force-exit --test-reporter=spec --test-name-pattern="${2:-.}" android/pruebas/*"${1:-}"*.test.mjs; code=$?
[ $code = 0 ] || { adb logcat -d >test-results/android/registro.txt; adb exec-out screencap -p >test-results/android/ultima.png; }
exit $code
