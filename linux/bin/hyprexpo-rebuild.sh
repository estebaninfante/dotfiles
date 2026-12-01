#!/usr/bin/env bash
# Rebuild + install the local hyprexpo fork with the local patch.
#
# The patch (linux/patches/hyprexpo-local.patch) bundles:
#   - "instant retarget": close() re-targets the running animation and
#     kb_selectn works while closing, so a rapid SUPER+<n> redirects mid-flight.
#   - the experimental 3D grid (Overview3D.*: perspective-warped tiles behind
#     plugin:hyprexpo:threed_enable, default off).
#   - scripts/verify-3d.sh + the nested dev scaffolding.
#
# This rebuilds from the pinned upstream commit + the local patch and installs
# into the hyprpm cache the config loads from. Re-run after `hyprpm update`
# (which would otherwise overwrite the .so with a stock build).
set -euo pipefail

PIN=5891014c611e1bd56d0121143f0221d46b5c0967
REPO=https://github.com/sandwichfarm/hyprexpo

HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
PATCH="$HERE/../patches/hyprexpo-local.patch"
SRC="${HYPREXPO_SRC:-$HOME/.cache/hyprexpo-src}"

INSTALL_USER="${SUDO_USER:-$USER}"
INSTALL_DIR="/var/cache/hyprpm/$INSTALL_USER/hyprexpo"
INSTALL_SO="$INSTALL_DIR/hyprexpo.so"

[ -f "$PATCH" ] || { echo "error: patch not found: $PATCH" >&2; exit 1; }

if [ ! -d "$SRC/.git" ]; then
    git clone "$REPO" "$SRC"
fi

git -C "$SRC" fetch --all --tags --quiet
git -C "$SRC" checkout -f --quiet "$PIN"
git -C "$SRC" reset --hard --quiet "$PIN"
git -C "$SRC" clean -fdq
git -C "$SRC" apply "$PATCH"
# Segundo patch, aparte a propósito: el de arriba son ~150 KB de diffs del fork y
# regenerarlo entero por un cambio de 4 líneas es ruido. Este va después, sobre el
# árbol ya parcheado.
git -C "$SRC" apply "$HERE/../patches/hyprexpo-current-workspace.patch"
# Tercer patch, tambien aparte: la etiqueta de la grilla se mide con pango en
# pixeles del monitor en vez de adivinar la caja. Los dos de arriba no lo pueden
# llevar porque el grande se regenera entero y el chico es del espacio actual.
git -C "$SRC" apply "$HERE/../patches/hyprexpo-label-fit.patch"
# Cuarto patch, tambien aparte: clic izquierdo en el fondo de la grilla = entrar
# a un espacio NUEVO del monitor. Va ultimo porque esta hecho contra el arbol que
# dejan los otros tres.
git -C "$SRC" apply "$HERE/../patches/hyprexpo-empty-click.patch"
# Quinto patch, ultimo: lienzo de workspaces (canvas_grid). La grilla pasa a ser
# una ventana 3x3 de un plano de celdas que crece en cualquier direccion;
# empujar al borde agrega la celda y el workspace nace al caer. Va ultimo porque
# esta hecho contra el arbol que dejan los otros cuatro.
git -C "$SRC" apply "$HERE/../patches/hyprexpo-canvas.patch"
# Sexto patch: foco en 8 direcciones (diagonales). El joystick manda "down-right"
# y la grilla mueve en un solo paso a la celda diagonal, en vez del recorrido en
# L (abajo y despues derecha) que obligaba a dos gestos.
git -C "$SRC" apply "$HERE/../patches/hyprexpo-kb-diagonal.patch"
# Septimo patch: seleccion animada. El tile al que vas a caer (joystick/teclado)
# crece con una animacion corta y el que tiene el puntero crece apenas; asi la
# seleccion se lee aunque el outline solo no alcance.
git -C "$SRC" apply "$HERE/../patches/hyprexpo-selection-scale.patch"
# Octavo patch: etiqueta arriba del tile (en el hueco, no sobre la ventana), sólo
# en espacios con ventanas, y outline fino en las celdas vacías ("acá podés caer").
git -C "$SRC" apply "$HERE/../patches/hyprexpo-label-above.patch"
# Noveno patch: ventanas dentro de cada tile. La cruceta elige la ventana del
# espacio enfocado (con su marco adentro del tile), L/R cambia de espacio,
# ZR+cruceta mueve la ventana elegida al espacio vecino y al caer se enfoca esa
# ventana. Dispatchers nuevos: kb_win / kb_movewin.
git -C "$SRC" apply "$HERE/../patches/hyprexpo-kb-windows.patch"
# Decimo patch: crecimiento compacto (canvas_grow). El set de 9 queda quieto en
# su grilla y los espacios que sobran (asientos de agentes, spaces abiertos a
# mano) se apilan debajo; la vista se agranda sola en cada apertura. La
# geometria se lee de la config EN CADA APERTURA: despues de instalar este .so,
# cambiar columns / rows / canvas_grow es `hyprctl keyword` (hot), sin rebuild
# ni reiniciar Hyprland.
git -C "$SRC" apply "$HERE/../patches/hyprexpo-canvas-grow.patch"

# Guard: el crecimiento compacto tiene que estar en el build (clave + modelo +
# cableado en la apertura).
if ! grep -q "plugin:hyprexpo:canvas_grow" "$SRC/PluginConfig.cpp" \
    || ! grep -q "SLayout compactLayout" "$SRC/CanvasGrid.cpp" \
    || ! grep -q "HyprexpoCanvas::compactLayout(gridStartID" "$SRC/Overview.cpp"; then
    echo "error: el patch perdio el crecimiento compacto de la grilla (canvas_grow)" >&2
    echo "       ver linux/patches/hyprexpo-canvas-grow.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: la navegación por ventanas tiene que estar en el build.
if ! grep -q "hyprexpo:kb_win" "$SRC/Dispatchers.cpp" \
    || ! grep -q "hyprexpo:kb_movewin" "$SRC/Dispatchers.cpp" \
    || ! grep -q "COverview::onKbWindow" "$SRC/OverviewInteraction.cpp" \
    || ! grep -q "COverview::onKbMoveWindow" "$SRC/OverviewInteraction.cpp"; then
    echo "error: el patch perdio la navegacion por ventanas (kb_win/kb_movewin)" >&2
    echo "       ver linux/patches/hyprexpo-kb-windows.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: la etiqueta tiene que quedar arriba y no mostrarse en vacíos.
if ! grep -q "plugin:hyprexpo:label_above" "$SRC/PluginConfig.cpp" \
    || ! grep -q "plugin:hyprexpo:label_skip_empty" "$SRC/PluginConfig.cpp" \
    || ! grep -q "tileHasWindows" "$SRC/OverviewRender.cpp" \
    || ! grep -q "plugin:hyprexpo:border_color_empty" "$SRC/OverviewRender.cpp"; then
    echo "error: el patch perdio la etiqueta arriba / outline de vacios" >&2
    echo "       ver linux/patches/hyprexpo-label-above.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: la escala animada tiene que estar en el build (clave + update).
if ! grep -q "plugin:hyprexpo:focus_scale" "$SRC/PluginConfig.cpp" \
    || ! grep -q "COverview::updateTileScales" "$SRC/OverviewRender.cpp" \
    || ! grep -q "updateTileScales();" "$SRC/OverviewRender.cpp"; then
    echo "error: el patch perdio la escala animada de la seleccion" >&2
    echo "       ver linux/patches/hyprexpo-selection-scale.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: las diagonales tienen que estar en el build (parser + dispatcher).
if ! grep -q "parseMoveDirection" "$SRC/HyprexpoLogic.cpp" \
    || ! grep -q "parseMoveDirection" "$SRC/Dispatchers.cpp" \
    || ! grep -q "parseMoveDirection" "$SRC/OverviewInteraction.cpp"; then
    echo "error: el patch perdio las diagonales de kb_focus" >&2
    echo "       ver linux/patches/hyprexpo-kb-diagonal.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: el lienzo tiene que estar en el build (modulo + clave + navegacion).
# Sin esto el .so queda con la grilla vieja y `canvas_grid` da unknown-key.
if ! grep -q "CanvasGrid.cpp" "$SRC/Makefile" \
    || ! grep -q "plugin:hyprexpo:canvas_grid" "$SRC/PluginConfig.cpp" \
    || ! grep -q "COverview::canvasMoveFocus" "$SRC/OverviewInteraction.cpp"; then
    echo "error: el patch perdio el lienzo de workspaces (canvas_grid)" >&2
    echo "       ver linux/patches/hyprexpo-canvas.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: el lienzo solo se expande con necesidad (el espacio del que se sale
# tiene ventanas). Sin esto vuelve a dejar caminar sobre celdas vacias (el 6
# vacio como trampolin al 21).
if ! grep -q "Regla del dueno: el lienzo parte de los 9" "$SRC/OverviewInteraction.cpp"; then
    echo "error: el patch perdio el gating de expansion del lienzo" >&2
    echo "       ver linux/patches/hyprexpo-canvas.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: el clic en el fondo tiene que abrir un espacio nuevo. Sin esto el clic
# vuelve a no hacer nada (es lo que hacia antes: solo se consumia el evento).
if ! grep -q "closeSelectingNewWorkspace" "$SRC/OverviewInteraction.cpp" \
    || ! grep -q "TARGET->closeSelectingNewWorkspace();" "$SRC/Overview.cpp"; then
    echo "error: el patch perdio el clic en el fondo (workspace nuevo)" >&2
    echo "       ver linux/patches/hyprexpo-empty-click.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: la etiqueta tiene que seguir midiendose sola. Si el patch se perdio, el
# texto vuelve a cortarse en la grilla (a escala 2 la caja adivinada era la mitad
# de lo que ocupa la fuente).
if ! grep -q "labelLayout(PangoLayout\*" "$SRC/Overview.cpp" || ! grep -q "renderNumberTexture(label, col, MON->m_scale, fsz, sz)" "$SRC/OverviewRender.cpp"; then
    echo "error: el patch perdio la etiqueta medida con pango (el texto se corta en la grilla)" >&2
    echo "       ver linux/patches/hyprexpo-label-fit.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard: el espacio actual tiene que estar siempre en la grilla dinámica, aunque
# esté vacío (si no, no hay tile del espacio en el que estás: el space vacío no se
# ve y volar a un destino sin ventanas deja la grilla abierta con el zoom del peek).
if ! grep -q "El espacio en el que estas SIEMPRE va en la grilla" "$SRC/Overview.cpp"; then
    echo "error: el patch perdio el espacio actual en la grilla dinamica" >&2
    echo "       ver linux/patches/hyprexpo-current-workspace.patch y hyprexpo-changes.md" >&2
    exit 1
fi

# Guard anti-regresion: los previews en vivo de tiles en otros workspaces
# dependen de COverview::startLiveRefresh (timer 33ms que recaptura tiles
# ocultos; sin ella las terminales en otros espacios quedan congeladas en la
# captura de apertura — regresion del rebase 77a961d). Si el patch llego a
# perder ese hunk, fallar en vez de instalar un build roto.
if ! grep -q "startLiveRefresh" "$SRC/OverviewInteraction.cpp"; then
    echo "error: el patch perdio startLiveRefresh (preview en vivo de tiles ocultos)" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

if ! grep -q "hoverSelectParked" "$SRC/OverviewInteraction.cpp" || ! grep -q "armHoverSelectPark" "$SRC/Overview.cpp"; then
    echo "error: el patch perdio el park timer de hover-select (seleccion al abrir por la esquina)" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

# El repintado del fondo real ahora vive en OverviewRender.cpp (antes en main.cpp,
# donde quedaba DESPUES de los tiles y los tapaba).
if ! grep -q "background_transparent" "$SRC/PluginConfig.cpp" || ! grep -q "backgroundTransparent" "$SRC/OverviewRender.cpp"; then
    echo "error: el patch perdio background_transparent (fondo transparente para video de linux-wallpaperengine)" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

if ! grep -q "keep_layers" "$SRC/PluginConfig.cpp" || ! grep -q "keep_layers" "$SRC/main.cpp" || ! grep -q "ZWLR_LAYER_SHELL_V1_LAYER_OVERLAY" "$SRC/main.cpp"; then
    echo "error: el patch perdio keep_layers (barra y overlays de voz visibles sobre el overview)" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

# Guards anti-regresion de orientacion. El overview 3D tiene que proyectarse desde
# el pixel-space del monitor (m_pixelSize, el buffer sin rotar) con el transform de
# salida: ese es el unico par que cubre la pantalla entera con la rotacion incluida.
# Con m_transformedSize (el tamano ya rotado) los ejes se entrecruzan y la grilla
# queda anisotropica y fuera de cuadro; sin transform queda entera pero girada 90.
# Ademas la captura de los previews tiene que salir en el espacio ya rotado del
# monitor (transformedSize), sin el flip de 180 que solo servia para 180 grados.
# Ver "2026-11-10 - overview 3D en pantalla girada" en el changes.
if ! grep -q "outputProjection(MON->m_pixelSize, Math::wlTransformToHyprutils(MON->m_transform))" "$SRC/OverviewRender.cpp"; then
    echo "error: la projection 3D tiene que ser pixel-space (m_pixelSize) + transform de salida" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

if grep -q "outputProjection(MON->m_transformedSize" "$SRC/OverviewRender.cpp"; then
    echo "error: la projection 3D volvio a usar el tamano rotado en vez del buffer (grilla anisotropica en vertical)" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

# Captura de previews en monitor rotado: tamano transformado + updateMatrix() al
# falsear el transform y al restaurarlo (sin eso las superficies usan la proyeccion
# cacheada del monitor real: contenido al 80%/recortado), y SIN flip de 180.
if ! grep -q "captureBox = {{0, 0}, monitorState.transformedSize()};" "$SRC/OverviewCapture.cpp" \
    || ! grep -q "request.monitor->updateMatrix();" "$SRC/OverviewCapture.cpp" \
    || ! grep -q "m_monitor->updateMatrix();" "$SRC/OverviewCapture.cpp" \
    || grep -q "HYPRUTILS_TRANSFORM_180" "$SRC/OverviewCapture.cpp"; then
    echo "error: la captura de previews perdio updateMatrix() o volvio el flip de 180" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

# Grilla tambien con layout scrolling (monitors.lua usa scrolling en vertical).
if ! grep -q "plugin:hyprexpo:scrolling_overview" "$SRC/IOverviewSession.cpp" || ! grep -q "plugin:hyprexpo:scrolling_overview" "$SRC/PluginConfig.cpp"; then
    echo "error: el patch perdio scrolling_overview (la grilla con layout scrolling)" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

# Fondo por monitor del overview: el plugin pinta en cada pantalla el MISMO archivo
# que hyprpaper tiene para esa salida (sin eso, con dos wallpapers distintos el
# overview de una pantalla muestra el fondo de la otra). Ver hyprexpo-changes.md.
if ! grep -q "plugin:hyprexpo:background_image_monitors" "$SRC/PluginConfig.cpp" \
    || ! grep -q "background_image_monitors" "$SRC/OverviewRender.cpp" \
    || ! grep -q "background_image_monitors" "$SRC/OverviewCapture.cpp"; then
    echo "error: el patch perdio background_image_monitors (fondo por monitor del overview)" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

if ! grep -q "makeEGLCurrent" "$SRC/Overview3D.cpp" || ! grep -q "HYPREXPO_DEV_TRANSFORM" "$SRC/scripts/run-nested.sh"; then
    echo "error: el patch perdio el EGL current del init 3D o la rotacion del harness nested" >&2
    echo "       ver linux/config/hypr/hyprexpo-changes.md" >&2
    exit 1
fi

make -C "$SRC" -j"$(nproc)"

sudo install -Dm755 "$SRC/hyprexpo.so" "$INSTALL_SO"

# NUNCA hacer `hyprctl plugin unload/load` en la sesion viva: descargar un
# plugin que registra pass elements/hooks tumba Hyprland (crash -> safe-mode,
# se pierden las apps). El .so nuevo se aplica al reiniciar Hyprland; para
# probar sin reiniciar usar el harness anidado (hyprexpo-verify-3d.sh).
echo "installed: $INSTALL_SO (aplica en el proximo arranque de Hyprland)"
