#!/usr/bin/env bash
# verify/voz-dictado-fondo.sh — el dictado baja el resto del audio y lo devuelve.
#
# Síntoma que protege: dictabas con música o un video de fondo y el audio
# seguía a volumen completo (entraba al micrófono y Whisper lo transcribía).
# Mientras grabás, lo que suena baja a DICTADO_FONDO (35 %) y vuelve a su
# volumen original al cerrar, incluso si el grabador muere de golpe.
#
# Solo lee el repo y corre un arnés en python: no toca el audio del usuario ni
# necesita el servicio de dictado levantado.
#
# Uso:
#   scripts/verify/voz-dictado-fondo.sh          # texto
#   scripts/verify/voz-dictado-fondo.sh --quiet  # solo FALLA
set -uo pipefail

QUIET=0
[ "${1:-}" = "--quiet" ] && QUIET=1

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DICTADO="$REPO/linux/bin/dictado"

fails=0
ok()   { [ "$QUIET" = 1 ] || printf '  ok    %s\n' "$*"; }
fail() { fails=$((fails + 1)); printf '  FALLA %s\n' "$*"; }

[ -f "$DICTADO" ] || { echo "no encuentro $DICTADO" >&2; exit 1; }

if out="$(XDG_RUNTIME_DIR="$(mktemp -d)" DICTADO_FONDO=0.35 python3 - "$DICTADO" <<'PY'

import importlib.machinery
import importlib.util
import json
import os
import sys

loader = importlib.machinery.SourceFileLoader("dictado", sys.argv[1])
spec = importlib.util.spec_from_loader("dictado", loader)
d = importlib.util.module_from_spec(spec)
loader.exec_module(d)

streams = [
    {"index": 1, "corked": False, "volume": {"mono": {"value": 65536}},
     "properties": {"application.name": "Brave"}},
    {"index": 2, "corked": False, "volume": {"mono": {"value": 32768}},
     "properties": {"application.name": "Spotify"}},
]
puestos = []


def falso_list(*_args):
    return json.loads(json.dumps(streams))


def falso_poner(indice, volumenes):
    puestos.append((indice, list(volumenes)))
    for stream in streams:
        if stream["index"] == indice:
            for i, canal in enumerate(stream["volume"].values()):
                canal["value"] = volumenes[min(i, len(volumenes) - 1)]


def volumen(indice):
    for stream in streams:
        if stream["index"] == indice:
            return next(iter(stream["volume"].values()))["value"]
    return None


d._pactl_json = falso_list
d._poner_volumen = falso_poner

fallos = []


def check(nombre, cond):
    if cond:
        print(f"ok {nombre}", flush=True)
    else:
        print(f"FALLA {nombre}", flush=True)
        fallos.append(nombre)


# baja todos los streams vivos y guarda el original
fondo = d.Fondo()
fondo.bajar()
check("Brave baja a 35 %", volumen(1) == round(65536 * 0.35))
check("Spotify baja a 35 %", volumen(2) == round(32768 * 0.35))
check("el estado queda en disco", os.path.exists(d.ATENUADO))

# lo que empieza a sonar en medio del dictado también baja
streams.append({"index": 3, "corked": False, "volume": {"mono": {"value": 50000}},
                "properties": {"application.name": "VLC"}})
streams.append({"index": 5, "corked": False, "volume": {"mono": {"value": 60000}},
                "properties": {"application.name": "Firefox"}})
fondo.alcanzar()
check("VLC (nuevo) baja a 35 %", volumen(3) == round(50000 * 0.35))
check("Firefox (nuevo) baja a 35 %", volumen(5) == round(60000 * 0.35))

# si otro actor sube el volumen mientras dictás, no se pisa al restaurar
next(s for s in streams if s["index"] == 5)["volume"]["mono"]["value"] = 40000

# cerrar un stream no rompe la restauración
streams = [s for s in streams if s["index"] != 2]

# al cerrar, cada stream vivo vuelve a su volumen original
fondo.devolver()
check("Brave vuelve a 100 %", volumen(1) == 65536)
check("VLC vuelve a 100 %", volumen(3) == 50000)
check("Firefox conserva lo que puso el usuario", volumen(5) == 40000)
check("el estado se limpia", not os.path.exists(d.ATENUADO))
check("nada quedó activo", fondo.activo is False)

# un grabador muerto de golpe no deja el audio bajo para siempre
with open(d.ATENUADO, "w", encoding="utf-8") as fh:
    json.dump([{"app": "Spotify", "volumen": [32768]}], fh)
streams = [{"index": 4, "corked": False, "volume": {"mono": {"value": 11469}},
            "properties": {"application.name": "Spotify"}}]
fondo = d.Fondo()
fondo.bajar()
check("restaura antes de volver a bajar", volumen(4) == round(32768 * 0.35))
fondo.devolver()
check("y devuelve el original", volumen(4) == 32768)

# DICTADO_FONDO=0 lo apaga
os.environ["DICTADO_FONDO"] = "0"
puestos.clear()
fondo = d.Fondo()
fondo.bajar()
check("apagado no toca el volumen", puestos == [])
check("apagado no deja estado", not os.path.exists(d.ATENUADO))
fondo.devolver()

sys.exit(1 if fallos else 0)
PY
)"; then
    while IFS= read -r linea; do
        case "$linea" in
            ok\ *) ok "${linea#ok }" ;;
            FALLA\ *) fail "${linea#FALLA }" ;;
        esac
    done <<<"$out"
else
    fail "el arnés de python terminó con error"
    while IFS= read -r linea; do
        case "$linea" in
            FALLA\ *) fail "${linea#FALLA }" ;;
        esac
    done <<<"$out"
fi

if [ "$fails" -ne 0 ]; then
    printf '\n%d falla(s)\n' "$fails" >&2
    exit 1
fi
[ "$QUIET" = 1 ] || printf '\ntodo ok\n'
