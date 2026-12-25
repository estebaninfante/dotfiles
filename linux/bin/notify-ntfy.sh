#!/usr/bin/env bash
# Aviso push por ntfy. Uso: notify-ntfy.sh "Titulo" "Mensaje" [prioridad] [tags]
set -u

TITLE="${1:-Aviso}"
MESSAGE="${2:-Apagado en curso.}"
PRIORITY="${3:-3}"
TAGS="${4:-computer}"
TOPIC="${NTFY_TOPIC:-opencode-laptop}"

/usr/bin/curl --fail --silent --show-error --max-time 6 --connect-timeout 2 \
  -X POST "https://ntfy.sh/${TOPIC}" \
  -H "Title: ${TITLE}" \
  -H "Priority: ${PRIORITY}" \
  -H "Tags: ${TAGS}" \
  --data-raw "${MESSAGE}" >/dev/null
