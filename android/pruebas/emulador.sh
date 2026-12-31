#!/usr/bin/env bash
# Crea y arranca el móvil emulado, sin pantalla, y espera a que se pueda usar.
set -euo pipefail
image="system-images;android-36;default;x86_64"
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd -n oga -k "$image" -d pixel_6 --force >/dev/null
nohup emulator -avd oga -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu swiftshader_indirect -memory 2048 -cores 2 >"${TMPDIR:-/tmp}/emulador.log" 2>&1 &
adb wait-for-device
# En una máquina cargada, los avisos de «no responde» taparían lo que se prueba. Se ocultan ya durante el arranque: el que sale antes se queda abierto.
for _ in $(seq 240); do adb shell settings put global hide_error_dialogs 1 >/dev/null 2>&1 || true; [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 1; done
[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] || { echo "el móvil emulado no arranca"; tail -30 "${TMPDIR:-/tmp}/emulador.log"; exit 1; }
for s in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global "$s" 0; done
adb shell settings put system screen_off_timeout 1800000
adb shell locksettings set-disabled false >/dev/null # con pantalla de bloqueo, como un móvil de verdad
# Recién arrancado, el sistema vuelve a poner la pantalla de bloqueo encima: se da por listo cuando lleva diez segundos sin ella.
calm=0; for _ in $(seq 120); do
  if [[ $(adb shell dumpsys window) == *isKeyguardShowing=true* ]]; then calm=0; adb shell wm dismiss-keyguard; else calm=$((calm + 1)); fi
  [ $calm -lt 10 ] || break; sleep 1
done
echo "móvil emulado en marcha: Android $(adb shell getprop ro.build.version.release | tr -d '\r')"
