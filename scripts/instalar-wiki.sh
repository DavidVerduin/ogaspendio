#!/usr/bin/env bash
# Instala en el servidor el temporizador que publica los PR fusionados en la wiki cada 15 minutos.
# Copia el script fuera del repo para que cambiar de rama no le afecte. Repetirlo lo actualiza.
set -euo pipefail
cd "$(dirname "$0")"
lib="$HOME/.local/share/ogaspendio"; units="$HOME/.config/systemd/user"
mkdir -p "$lib" "$units"; install -m 755 wiki.py "$lib/wiki.py"
# systemd no hereda el PATH de la sesión: hay que decirle dónde están `gh` y `docker`.
path="$(dirname "$(command -v gh)"):$(dirname "$(command -v docker)"):/usr/local/bin:/usr/bin:/bin"
cat >"$units/ogaspendio-wiki.service" <<U
[Unit]
Description=Publica en la wiki los PR fusionados de Ogaspendio
[Service]
Type=oneshot
Environment=PATH=$path
ExecStart=/usr/bin/env python3 %h/.local/share/ogaspendio/wiki.py
U
cat >"$units/ogaspendio-wiki.timer" <<'U'
[Unit]
Description=Historial de Ogaspendio en la wiki, cada 15 minutos
[Timer]
OnCalendar=*:0/15
Persistent=true
[Install]
WantedBy=timers.target
U
systemctl --user daemon-reload && systemctl --user enable --now ogaspendio-wiki.timer
