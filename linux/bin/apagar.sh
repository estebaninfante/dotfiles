#!/usr/bin/env bash
/home/eztvn/.local/bin/notify-ntfy.sh "Apagado manual" "La maquina se apaga desde apagar.sh." 4 computer || true
sleep 2
systemctl poweroff
