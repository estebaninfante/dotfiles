#!/usr/bin/env bash
# test-pausa-sin-foco.sh — prueba de integración del modo "pausa sin foco".
#
# Corre en un bus D-Bus privado con un mpv real (MPRIS) y un hyprctl falso que
# simula ventanas, títulos y foco. No toca la sesión del usuario.
# Uso: bash ~/dotfiles/linux/tests/test-pausa-sin-foco.sh
set -u

if [ "${1:-}" != "--inner" ]; then
    exec dbus-run-session -- bash "$0" --inner
fi

SCRIPT="${PAUSA_SIN_FOCO_SCRIPT:-$HOME/dotfiles/linux/bin/pausa-sin-foco}"
FIXTURE_SPOTIFY="$HOME/dotfiles/linux/tests/fake-mpris-spotify.py"
MPV_PID=
FAKE_PID=
DAEMON_PID=
PASS=0
FAIL=0
TMP=$(mktemp -d)

cleanup() {
    [ -n "$DAEMON_PID" ] && kill "$DAEMON_PID" 2>/dev/null
    [ -n "$MPV_PID" ] && kill "$MPV_PID" 2>/dev/null
    [ -n "$FAKE_PID" ] && kill "$FAKE_PID" 2>/dev/null
    wait 2>/dev/null
    rm -rf "$TMP"
}
trap cleanup EXIT

pass() { PASS=$((PASS + 1)); printf 'ok - %s\n' "$1"; }
fail() { FAIL=$((FAIL + 1)); printf 'FAIL - %s\n' "$1"; }

assert_eq() {
    if [ "$1" = "$2" ]; then
        pass "$3"
    else
        fail "$3 (esperado $1, obtuvo $2)"
    fi
}

wait_status() {
    local player=$1 want=$2 i
    for i in $(seq 1 60); do
        [ "$(playerctl -p "$player" status 2>/dev/null)" = "$want" ] && return 0
        sleep 0.2
    done
    return 1
}

start_daemon() {
    "$SCRIPT" daemon >/dev/null 2>&1 &
    DAEMON_PID=$!
    sleep 0.5
}

stop_daemon() {
    if [ -n "$DAEMON_PID" ]; then
        kill "$DAEMON_PID" 2>/dev/null
        wait "$DAEMON_PID" 2>/dev/null
        DAEMON_PID=
    fi
}

add_window() { # address pid title
    jq -cn --arg address "$1" --argjson pid "$2" --arg title "$3" \
        '{address: $address, pid: $pid, title: $title, class: "prueba"}' >>"$FAKE_WINDOWS"
}

set_active() { printf '%s\n' "$1" >"$FAKE_ACTIVE"; }

reset_windows() {
    : >"$FAKE_WINDOWS"
    add_window 0xmpv "$MPV_PID" "Video de prueba - YouTube - Brave"
    add_window 0xotra 999999 "Otra aplicación"
}

# hyprctl falso: las ventanas y la ventana activa salen de dos archivos.
cat >"$TMP/hyprctl" <<'EOF'
#!/usr/bin/env bash
case "${2:-}" in
    activewindow)
        addr=$(cat "$FAKE_ACTIVE" 2>/dev/null)
        if [ -n "$addr" ] && [ -s "$FAKE_WINDOWS" ]; then
            jq -cs --arg a "$addr" 'map(select(.address == $a)) | first // {}' "$FAKE_WINDOWS"
        else
            printf '{}\n'
        fi
        ;;
    clients)
        if [ -s "$FAKE_WINDOWS" ]; then jq -s . "$FAKE_WINDOWS"; else printf '[]\n'; fi
        ;;
    monitors)
        printf '[{"name": "PRUEBA"}]\n'
        ;;
    *)
        printf '{}\n'
        ;;
esac
EOF
chmod +x "$TMP/hyprctl"

ffmpeg -v error -f lavfi -i anullsrc=r=44100:cl=stereo -t 30 -q:a 9 "$TMP/audio.mp3" \
    || { echo "no pude generar el audio de prueba"; exit 1; }

mpv --no-config --no-video --ao=null --really-quiet --loop-file=inf \
    --script=/usr/lib/mpv-mpris/mpris.so --force-media-title="Video de prueba" \
    "$TMP/audio.mp3" >/dev/null 2>&1 &
MPV_PID=$!
wait_status mpv Playing || { echo "mpv no quedó reproduciendo"; exit 1; }

export FAKE_ACTIVE="$TMP/active" FAKE_WINDOWS="$TMP/windows"
export PAUSA_SIN_FOCO_STATE="$TMP/state"
export PAUSA_SIN_FOCO_HYPRCTL="$TMP/hyprctl"
export PAUSA_SIN_FOCO_INTERVAL=0.2
export PAUSA_SIN_FOCO_NOTIFY=0
mkdir -p "$TMP/state"
STATE="$TMP/state"

reset_windows
set_active 0xmpv
start_daemon

# 1. Con foco, reproduce.
sleep 1
assert_eq "Playing" "$(playerctl -p mpv status 2>/dev/null)" "con foco sigue reproduciendo"

# 2. Pierde el foco: se pausa y lo recuerda.
set_active 0xotra
if wait_status mpv Paused; then pass "al perder el foco se pausa"; else fail "al perder el foco se pausa"; fi
if grep -Fxq mpv "$STATE/paused" 2>/dev/null; then pass "recuerda que lo pausó el modo"; else fail "recuerda que lo pausó el modo"; fi

# 3. Recupera el foco: se reanuda.
set_active 0xmpv
if wait_status mpv Playing; then pass "al volver el foco reanuda"; else fail "al volver el foco reanuda"; fi
if [ ! -s "$STATE/paused" ]; then pass "al reanudar limpia la pausa propia"; else fail "al reanudar limpia la pausa propia"; fi

# 4. Una pausa manual del usuario no se toca.
playerctl -p mpv pause >/dev/null 2>&1
set_active 0xotra
sleep 0.8
assert_eq "Paused" "$(playerctl -p mpv status 2>/dev/null)" "una pausa manual sigue pausada sin foco"
if [ ! -s "$STATE/paused" ]; then pass "no se apropia de una pausa manual"; else fail "no se apropia de una pausa manual"; fi
set_active 0xmpv
sleep 0.6
assert_eq "Paused" "$(playerctl -p mpv status 2>/dev/null)" "al volver no reanuda una pausa manual"
playerctl -p mpv play >/dev/null 2>&1

# 5. Un reproductor sin ventana no se toca.
: >"$FAKE_WINDOWS"
add_window 0xotra 999999 "Otra aplicación"
set_active 0xotra
sleep 1
assert_eq "Playing" "$(playerctl -p mpv status 2>/dev/null)" "un reproductor sin ventana no se pausa"
reset_windows
set_active 0xmpv
sleep 0.4

# 6. Apagar el modo libera lo pausado y deja de actuar.
set_active 0xotra
if wait_status mpv Paused; then pass "con el modo prendido pausa"; else fail "con el modo prendido pausa"; fi
"$SCRIPT" off >/dev/null 2>&1
if wait_status mpv Playing; then pass "apagar el modo libera la pausa propia"; else fail "apagar el modo libera la pausa propia"; fi
assert_eq "off" "$("$SCRIPT" status)" "status dice off"
playerctl -p mpv pause >/dev/null 2>&1
playerctl -p mpv play >/dev/null 2>&1
sleep 0.3
set_active 0xotra
sleep 1
assert_eq "Playing" "$(playerctl -p mpv status 2>/dev/null)" "apagado no pausa al perder el foco"
"$SCRIPT" on >/dev/null 2>&1
assert_eq "on" "$("$SCRIPT" status)" "status dice on"
if wait_status mpv Paused; then pass "prender el modo vuelve a pausar"; else fail "prender el modo vuelve a pausar"; fi
set_active 0xmpv
wait_status mpv Playing

# 7. La pausa propia sobrevive a un reinicio del daemon.
set_active 0xotra
wait_status mpv Paused
stop_daemon
start_daemon
set_active 0xmpv
if wait_status mpv Playing; then pass "tras reiniciar el daemon reanuda lo que pausó"; else fail "tras reiniciar el daemon reanuda lo que pausó"; fi

# 8. Varias ventanas del mismo navegador: manda la ventana que tiene el video.
#    El título del MPRIS ("Video de prueba") está en la ventana 0xmpv; paso el
#    foco a otra ventana del MISMO PID (0xtrabajo) y se tiene que pausar.
add_window 0xtrabajo "$MPV_PID" "Trabajo - Brave"
set_active 0xtrabajo
if wait_status mpv Paused; then pass "otra ventana del mismo navegador también pausa"; else fail "otra ventana del mismo navegador también pausa"; fi
set_active 0xmpv
if wait_status mpv Playing; then pass "volver a la ventana del video reanuda"; else fail "volver a la ventana del video reanuda"; fi

# 9. Spotify nunca se toca.
python3 "$FIXTURE_SPOTIFY" "$TMP/spotify.log" >/dev/null 2>&1 &
FAKE_PID=$!
for i in $(seq 1 40); do
    [ "$(playerctl -p spotify status 2>/dev/null)" = "Playing" ] && break
    sleep 0.2
done
add_window 0xspot "$FAKE_PID" "Spotify"
set_active 0xmpv
sleep 1.2
assert_eq "Playing" "$(playerctl -p spotify status 2>/dev/null)" "Spotify sigue reproduciendo aunque no tenga foco"
if [ ! -s "$TMP/spotify.log" ]; then pass "Spotify no recibió pause ni play"; else fail "Spotify no recibió pause ni play"; fi

echo
if [ "$FAIL" -eq 0 ]; then
    echo "TODO OK: $PASS pruebas"
    exit 0
fi
echo "FALLARON: $FAIL (pasaron $PASS)"
exit 1
