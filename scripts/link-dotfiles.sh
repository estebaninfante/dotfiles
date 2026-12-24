#!/usr/bin/env bash
# link-dotfiles.sh — Crea/actualiza los symlinks del repo hacia $HOME.
#
# Idempotente: se puede correr las veces que haga falta. Unico comando que
# aplica el inventario de configs/scripts del repo a la maquina.
#
# Uso:
#   bash ~/dotfiles/scripts/link-dotfiles.sh          # aplica
#   bash ~/dotfiles/scripts/link-dotfiles.sh --dry    # solo muestra
#
# El repo (~/dotfiles) es la fuente de verdad. Los destinos en ~/.config,
# ~/.local/bin y ~/ son symlinks al repo (salvo excepciones marcadas).
set -uo pipefail

REPO="${HOME}/dotfiles"
CONFIG_SRC="${REPO}/linux/config"
BIN_SRC="${REPO}/linux/bin"
HOME_SRC="${REPO}/linux/home"

DRY=false
[ "${1:-}" = "--dry" ] && DRY=true

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
ok()   { echo -e "${GREEN}[OK]${NC}    $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC}  $1"; }
err()  { echo -e "${RED}[ERROR]${NC} $1"; }
info() { echo -e "${CYAN}[INFO]${NC}  $1"; }
header(){ echo -e "\n\033[1m═══ $1 ═══\033[0m"; }

# ── Inventario ─────────────────────────────────────────────────
# Directorios de config -> ~/.config/<name> (symlink)
CONFIG_DIRS=(
    hypr waybar kitty nvim kanata fastfetch herdr
    mako swaync swayosd avizo btop gh opencode quickshell tmux
    gesturecontrol voice caveman mise present-remote pi wireplumber liberar
)
# Archivos sueltos -> ~/.config/<name> (symlink).
# user-dirs.dirs NO va acá: se genera desde user-dirs.dirs.template (ver abajo).
CONFIG_FILES=(
    libinput-gestures.conf mimeapps.list user-dirs.locale
)
# Archivos de home -> ~/<name> (symlink)
HOME_FILES=( .bashrc .gitconfig )
# Directorios copiados (no symlink): apps que reescriben su config
COPY_DIRS=( input-remapper-2 )
# Machine-specific: se copia config.<machine>.toml -> ~/.config/lan-mouse/config.toml
LANMOUSE_SRC="${CONFIG_SRC}/lan-mouse"
# VS Code: solo settings.json y keybindings.json dentro de ~/.config/Code/User
# (el resto del dir User lo reescribe el editor; no se symlinkea entero)
VSCODE_SRC="${CONFIG_SRC}/vscode/User"
VSCODE_DST="${HOME}/.config/Code/User"

LINKED=0; SKIPPED=0; BACKED=0

# Los backups NO van al lado del destino: una copia hermana de una skill o de un
# agente (p.ej. ~/.pi/agent/skills/x.pre-dotfiles.2026...) se lee como otra skill
# con el mismo nombre y tapa a la buena. Van todos a un directorio de estado.
BACKUP_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/dotfiles-backups"

# link_path <src> <dst> <clobber:true|false>
link_path() {
    local src="$1" dst="$2" clobber="${3:-true}"
    if [ ! -e "$src" ] && [ ! -L "$src" ]; then
        warn "origen no existe: $src"
        SKIPPED=$((SKIPPED+1)); return
    fi
    if [ -L "$dst" ]; then
        if [ "$(readlink "$dst")" = "$src" ]; then
            ok "$dst"; return
        fi
        $DRY && { info "(dry) repoint $dst -> $src"; LINKED=$((LINKED+1)); return; }
        rm -f "$dst"; ln -s "$src" "$dst"
        ok "reapuntado $dst"; LINKED=$((LINKED+1)); return
    fi
    if [ -e "$dst" ]; then
        if [ "$clobber" = true ]; then
            local rel="${dst#${HOME}/}"
            local bak="${BACKUP_DIR}/${rel//\//__}.pre-dotfiles.$(date +%Y%m%d%H%M%S)"
            $DRY && { info "(dry) backup $dst -> $bak + symlink"; BACKED=$((BACKED+1)); return; }
            mkdir -p "$(dirname "$bak")"
            mv "$dst" "$bak"; ln -s "$src" "$dst"
            warn "backup $dst -> $(basename "$bak"); symlink creado"; LINKED=$((LINKED+1)); BACKED=$((BACKED+1)); return
        fi
        warn "existe y no es symlink, no toco: $dst"
        SKIPPED=$((SKIPPED+1)); return
    fi
    $DRY && { info "(dry) crear $dst -> $src"; LINKED=$((LINKED+1)); return; }
    ln -s "$src" "$dst"
    ok "creado $dst"; LINKED=$((LINKED+1))
}

[ -d "$REPO/linux" ] || { err "No existe $REPO/linux — clona el repo primero."; exit 1; }

header "machine-type"
if [ ! -f "${HOME}/.config/machine-type" ]; then
    if [ -x "${REPO}/scripts/detect-machine.sh" ]; then
        mt="$(bash "${REPO}/scripts/detect-machine.sh")"
        [ -d "${HOME}/.config" ] || mkdir -p "${HOME}/.config"
        $DRY || echo "$mt" > "${HOME}/.config/machine-type"
        ok "machine-type = $mt"
    else
        warn "falta detect-machine.sh — no puedo escribir machine-type"
    fi
else
    ok "machine-type = $(cat "${HOME}/.config/machine-type")"
fi
MACHINE="$(cat "${HOME}/.config/machine-type" 2>/dev/null || echo desktop)"

mkdir -p "${HOME}/.config" "${HOME}/.local/bin" "${HOME}/.local/share/applications" "${HOME}/.local/share/icons"

header "Config dirs (~/.config)"
for name in "${CONFIG_DIRS[@]}"; do
    link_path "${CONFIG_SRC}/${name}" "${HOME}/.config/${name}" true
done

header "Config files (~/.config)"
for name in "${CONFIG_FILES[@]}"; do
    link_path "${CONFIG_SRC}/${name}" "${HOME}/.config/${name}" true
done

# user-dirs.dirs NO se symlinkea: xdg-user-dirs-update lo reescribe y el symlink
# se pierde en cada corrida (antes eso dejaba un .pre-dotfiles por corrida).
# Se GENERA desde la plantilla del repo, solo si el contenido cambió.
header "XDG user dirs (generado, no symlink)"
USERDIRS_SRC="${CONFIG_SRC}/user-dirs.dirs.template"
USERDIRS_DST="${HOME}/.config/user-dirs.dirs"
if [ -f "$USERDIRS_SRC" ]; then
    if [ ! -f "$USERDIRS_DST" ] || ! cmp -s "$USERDIRS_SRC" "$USERDIRS_DST"; then
        $DRY && info "(dry) generar $USERDIRS_DST desde plantilla" || {
            install -m 644 "$USERDIRS_SRC" "$USERDIRS_DST.$$" && mv "$USERDIRS_DST.$$" "$USERDIRS_DST"
            ok "generado $USERDIRS_DST"
        }
    else
        ok "$USERDIRS_DST (al día)"
    fi
else
    warn "falta ${USERDIRS_SRC}"
fi

header "Home files"
for name in "${HOME_FILES[@]}"; do
    link_path "${HOME_SRC}/${name}" "${HOME}/${name}" true
done

header "DeepSeek Harness (instrucciones globales + skills propias)"
# ~/.dsh/AGENTS.md son las instrucciones globales del harness (se leen en toda sesión,
# en cualquier workspace): traen la regla de delegar a Claude cuando un problema se
# estanca. Las skills propias del repo se enlazan a ~/.agents/skills, igual que las
# que instala Omarchy.
link_path "${REPO}/linux/agents/AGENTS.md" "${HOME}/.dsh/AGENTS.md" true
# Plugins propios del harness (comandos /claude y /skills): el repo es la fuente y
# ~/.dsh/plugins es symlink; después se asegura que el perfil web lo tenga instalado
# y con su entrada en el patch (si no, el harness no lo carga al arrancar).
if [ -d "${REPO}/linux/dsh/plugins" ]; then
    mkdir -p "${HOME}/.dsh/plugins"
    for d in "${REPO}/linux/dsh/plugins"/*/; do
        [ -d "$d" ] || continue
        link_path "${d%/}" "${HOME}/.dsh/plugins/$(basename "${d%/}")" true
    done
    PATCH="${HOME}/.dsh/profiles/web/cordis.patch.yml"
    if [ -f "$PATCH" ] && ! grep -q "dsh-local-claude-visible" "$PATCH"; then
        printf '\n# Comandos propios: /claude (delegaciones a Claude Code) y /skills (catálogo de skills).\n- insert:\n    - id: local-claude-visible\n      name: dsh-local-claude-visible\n' >> "$PATCH"
        ok "patch del perfil web: + local-claude-visible"
    fi
    if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-claude-visible" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
        dsh plugin --profile web add "file:${HOME}/.dsh/plugins/claude-visible" >/dev/null 2>&1 \
            && ok "perfil web: dsh-local-claude-visible instalado" \
            || warn "no pude instalar el plugin en el perfil web (correr: dsh plugin --profile web add file:~/.dsh/plugins/claude-visible)"
    fi

    # intra-turn (feedforward) queda APAGADO a pedido del usuario: el plugin vive
    # en linux/dsh/plugins/intra-turn con ENABLED=false. Para reactivarlo, volver
    # a agregar acá su entrada en el patch y su dependencia en el perfil.
    if [ -f "$PATCH" ] && ! grep -q "local-machine" "$PATCH"; then
        printf '\n# Página de proyectos: inventario vivo desde machine.db (estado, hechos, tareas).\n- insert:\n    - id: local-machine\n      name: dsh-local-machine\n' >> "$PATCH"
        ok "patch del perfil web: + local-machine"
    fi
    if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-machine" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
        dsh plugin --profile web add "file:${HOME}/.dsh/plugins/machine" >/dev/null 2>&1 \
            && ok "perfil web: dsh-local-machine instalado" \
            || warn "no pude instalar el plugin machine (correr: dsh plugin --profile web add file:~/.dsh/plugins/machine)"
    fi

    # Video en el panel lateral: streaming con Range en vez de leer el archivo entero.
    if [ -f "$PATCH" ] && ! grep -q "local-video-preview" "$PATCH"; then
        printf '\n# Video en el panel lateral: streaming con Range, sin cargar el archivo entero.\n- insert:\n    - id: local-video-preview\n      name: dsh-local-video-preview\n' >> "$PATCH"
        ok "patch del perfil web: + local-video-preview"
    fi
    if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-video-preview" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
        dsh plugin --profile web add "link:${HOME}/.dsh/plugins/video-preview" >/dev/null 2>&1 \
            && ok "perfil web: dsh-local-video-preview instalado" \
            || warn "no pude instalar el plugin video-preview (correr: dsh plugin --profile web add link:~/.dsh/plugins/video-preview)"
    fi

    # Panel de skills: catálogo del harness (roots de usuario) y lectura del SKILL.md.
    if [ -f "$PATCH" ] && ! grep -q "local-skills" "$PATCH"; then
        printf '\n# Panel de skills: catálogo del harness (roots de usuario), solo lectura.\n- insert:\n    - id: local-skills\n      name: dsh-local-skills\n' >> "$PATCH"
        ok "patch del perfil web: + local-skills"
    fi
    if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-skills" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
        dsh plugin --profile web add "link:${HOME}/.dsh/plugins/skills" >/dev/null 2>&1 \
            && ok "perfil web: dsh-local-skills instalado" \
            || warn "no pude instalar el plugin skills (correr: dsh plugin --profile web add link:~/.dsh/plugins/skills)"
    fi

    # Candado del tool bash: python3 no edita archivos (va por edit/write).
    if [ -f "$PATCH" ] && ! grep -q "local-bash-guard" "$PATCH"; then
        printf '\n# Candado del tool bash: python3 dentro de bash no puede editar archivos.\n- insert:\n    - id: local-bash-guard\n      name: dsh-local-bash-guard\n' >> "$PATCH"
        ok "patch del perfil web: + local-bash-guard"
    fi
    if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-bash-guard" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
        dsh plugin --profile web add "link:${HOME}/.dsh/plugins/bash-guard" >/dev/null 2>&1 \
            && ok "perfil web: dsh-local-bash-guard instalado" \
            || warn "no pude instalar bash-guard (correr: dsh plugin --profile web add link:~/.dsh/plugins/bash-guard)"
    fi

    # Búsqueda web con RustXNG: el tool web_search deja de usar la API paga de
    # DeepSeek; el provider levanta el servicio local solo cuando se necesita.
    if [ -f "$PATCH" ] && ! grep -q "local-web-search-rustxng" "$PATCH"; then
        printf '\n# Búsqueda web con RustXNG: el provider levanta el servicio solo cuando se usa.\n- insert:\n    - id: local-web-search-rustxng\n      name: dsh-local-web-search-rustxng\n' >> "$PATCH"
        ok "patch del perfil web: + local-web-search-rustxng"
    fi
    if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-web-search-rustxng" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
        dsh plugin --profile web add "link:${HOME}/.dsh/plugins/web-search-rustxng" >/dev/null 2>&1 \
            && ok "perfil web: dsh-local-web-search-rustxng instalado" \
            || warn "no pude instalar web-search-rustxng (correr: dsh plugin --profile web add link:~/.dsh/plugins/web-search-rustxng)"
    fi
    # El seam web apunta al provider: deepseek-official (pago) → rustxng (local).
    # fetchProvider http evita la ambigüedad con deepseek-fetch-api.
    if [ -f "$PATCH" ] && ! grep -q "searchProvider: rustxng" "$PATCH"; then
        printf '\n# El tool web_search sale por RustXNG, no por la API paga de DeepSeek.\n- id: web\n  config:\n    searchProvider: rustxng\n    fetchProvider: http\n' >> "$PATCH"
        ok "patch del perfil web: web.searchProvider=rustxng, web.fetchProvider=http"
    fi

    # Tareas por proyecto (carpeta) y evidencia real al final de cada conversación:
    # la lista vive en ~/.dsh/storages/local-tasks.json y la evidencia sale del log
    # de la sesión (archivos, comandos, tests, entregables, capturas y videos).
    if [ -f "$PATCH" ] && ! grep -q "local-tasks" "$PATCH"; then
        printf '\n# Tareas por proyecto (carpeta), evidencia y panel global de tareas.\n- insert:\n    - id: local-tasks\n      name: dsh-local-tasks\n    - id: local-evidence\n      name: dsh-local-evidence\n    - id: local-folder\n      name: dsh-local-folder\n    - id: local-board\n      name: dsh-local-board\n' >> "$PATCH"
        ok "patch del perfil web: + local-tasks, local-evidence, local-folder y local-board"
    fi
    for plugin in tasks evidence folder board; do
        if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-${plugin}" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
            dsh plugin --profile web add "link:${HOME}/.dsh/plugins/${plugin}" >/dev/null 2>&1 \
                && ok "perfil web: dsh-local-${plugin} instalado" \
                || warn "no pude instalar dsh-local-${plugin} (correr: dsh plugin --profile web add link:~/.dsh/plugins/${plugin})"
        fi
    done

    # Atajos propios: Ctrl+Alt+N crea una sesión nueva aunque dsh corra en el
    # navegador, donde Ctrl+N y Ctrl+T los toma Brave antes de que lleguen a la página.
    if [ -f "$PATCH" ] && ! grep -q "local-hotkeys" "$PATCH"; then
        printf '\n# Ctrl+Alt+N: sesión nueva desde el teclado, también dentro de Brave.\n- insert:\n    - id: local-hotkeys\n      name: dsh-local-hotkeys\n' >> "$PATCH"
        ok "patch del perfil web: + local-hotkeys"
    fi
    if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-hotkeys" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
        dsh plugin --profile web add "link:${HOME}/.dsh/plugins/hotkeys" >/dev/null 2>&1 \
            && ok "perfil web: dsh-local-hotkeys instalado" \
            || warn "no pude instalar dsh-local-hotkeys (correr: dsh plugin --profile web add link:~/.dsh/plugins/hotkeys)"
    fi

    # El asiento no queda abierto: al terminar el turno, el harness cierra las
    # ventanas que esa sesión abrió con `agent-seat run` (y el asiento si no
    # queda ninguna). Ver linux/bin/agent-seat (cerrar-sesion) y el vigía.
    if [ -f "$PATCH" ] && ! grep -q "local-seat-cierre" "$PATCH"; then
        printf '\n# Cierre del agent-seat al terminar el turno: no queda RAM colgada.\n- insert:\n    - id: local-seat-cierre\n      name: dsh-local-seat-cierre\n' >> "$PATCH"
        ok "patch del perfil web: + local-seat-cierre"
    fi
    if [ -f "$PATCH" ] && command -v dsh >/dev/null 2>&1 && ! grep -q "dsh-local-seat-cierre" "${HOME}/.dsh/profiles/web/package.json" 2>/dev/null; then
        dsh plugin --profile web add "link:${HOME}/.dsh/plugins/seat-cierre" >/dev/null 2>&1 \
            && ok "perfil web: dsh-local-seat-cierre instalado" \
            || warn "no pude instalar dsh-local-seat-cierre (correr: dsh plugin --profile web add link:~/.dsh/plugins/seat-cierre)"
    fi
fi
if [ -d "${REPO}/linux/agents/skills" ]; then
    mkdir -p "${HOME}/.agents/skills"
    for d in "${REPO}/linux/agents/skills"/*/; do
        [ -d "$d" ] || continue
        link_path "${d%/}" "${HOME}/.agents/skills/$(basename "${d%/}")" true
    done
fi

header "VS Code User (~/.config/Code/User)"
if [ -d "$VSCODE_SRC" ]; then
    mkdir -p "$VSCODE_DST"
    for f in "$VSCODE_SRC"/*.json; do
        [ -e "$f" ] || continue
        link_path "$f" "${VSCODE_DST}/$(basename "$f")" true
    done
else
    warn "no existe $VSCODE_SRC"
fi

header "Scripts (~/.local/bin)"
if [ -d "$BIN_SRC" ]; then
    for f in "$BIN_SRC"/*; do
        [ -e "$f" ] || continue
        link_path "$f" "${HOME}/.local/bin/$(basename "$f")" false
    done
fi

header "Desktop entries (~/.local/share/applications)"
DESKTOP_SRC="${CONFIG_SRC}/applications"
if [ -d "$DESKTOP_SRC" ]; then
    for f in "$DESKTOP_SRC"/*.desktop; do
        [ -e "$f" ] || continue
        link_path "$f" "${HOME}/.local/share/applications/$(basename "$f")" true
    done
else
    warn "no existe $DESKTOP_SRC"
fi

header "Iconos (~/.local/share/icons)"
ICONS_SRC="${REPO}/linux/share/icons"
if [ -d "$ICONS_SRC" ]; then
    while IFS= read -r -d '' f; do
        rel="${f#"$ICONS_SRC"/}"
        dst="${HOME}/.local/share/icons/${rel}"
        mkdir -p "$(dirname "$dst")"
        link_path "$f" "$dst" true
    done < <(find "$ICONS_SRC" -type f -print0)
else
    warn "no existe $ICONS_SRC"
fi

header "Pi agent (~/.pi/agent)"
# Toda la config de pi vive en el repo: extensions, skills, themes (cada item
# es un symlink) y settings.json (archivo suelto). NUNCA auth.json ni
# models-store.json (secrets / estado local de maquina).
PI_SRC="${REPO}/linux/pi/agent"
PI_DST="${HOME}/.pi/agent"
if [ -d "$PI_SRC" ]; then
    for sub in extensions skills themes; do
        # Si el origen no existe, decirlo: un inventario que se salta en silencio
        # se ve igual que uno aplicado (las extensiones de pi viven en
        # linux/pi/agent/desactivado/ cuando están apagadas a propósito).
        if [ ! -d "$PI_SRC/$sub" ]; then
            warn "pi: no existe $PI_SRC/$sub — no se enlaza nada de '$sub'"
            continue
        fi
        mkdir -p "$PI_DST/$sub"
        for f in "$PI_SRC/$sub"/*; do
            [ -e "$f" ] || continue
            link_path "$f" "${PI_DST}/${sub}/$(basename "$f")" true
        done
    done
    for f in "$PI_SRC"/*.json; do
        [ -e "$f" ] || continue
        link_path "$f" "${PI_DST}/$(basename "$f")" true
    done
else
    warn "no existe $PI_SRC"
fi

header "OMP agent (~/.omp/agent)"
# Solo la config de OMP (oh-my-pi) vive en el repo. Las credenciales van al
# store SQLite ~/.omp/agent/agent.db (local a la maquina, NUNCA al repo):
# se recrean con `omp login <provider>` o `omp auth import`.
OMP_SRC="${REPO}/linux/omp/agent"
OMP_DST="${HOME}/.omp/agent"
if [ -d "$OMP_SRC" ]; then
    mkdir -p "$OMP_DST"
    for f in "$OMP_SRC"/config.yml "$OMP_SRC"/config.yaml "$OMP_SRC"/AGENTS.md; do
        [ -e "$f" ] || continue
        link_path "$f" "${OMP_DST}/$(basename "$f")" true
    done
else
    warn "no existe $OMP_SRC"
fi

header "Claude Code (~/.claude)"
# Solo la regla global de agentes. El resto de ~/.claude (sesiones, auth,
# plugins) es estado local de la maquina y NO se versiona.
CLAUDE_SRC="${REPO}/linux/claude"
if [ -f "$CLAUDE_SRC/CLAUDE.md" ]; then
    mkdir -p "${HOME}/.claude"
    link_path "$CLAUDE_SRC/CLAUDE.md" "${HOME}/.claude/CLAUDE.md" true
else
    warn "no existe $CLAUDE_SRC/CLAUDE.md"
fi

header "Copias (no symlink)"
for name in "${COPY_DIRS[@]}"; do
    src="${CONFIG_SRC}/${name}"
    dst="${HOME}/.config/${name}"
    [ -d "$src" ] || { warn "origen no existe: $src"; continue; }
    if [ -d "$dst" ] && [ ! -L "$dst" ]; then
        $DRY || cp -ru "$src/." "$dst/"
        ok "$dst (copiado)"
    else
        $DRY && { info "(dry) copiar $src -> $dst"; continue; }
        rm -rf "$dst"; mkdir -p "$dst"; cp -r "$src/." "$dst/"
        ok "creado $dst (copiado)"
    fi
done

header "lan-mouse (machine: $MACHINE)"
if [ -f "${LANMOUSE_SRC}/config.${MACHINE}.toml" ]; then
    mkdir -p "${HOME}/.config/lan-mouse"
    if [ -f "${LANMOUSE_SRC}/lan-mouse.pem" ] && [ ! -f "${HOME}/.config/lan-mouse/lan-mouse.pem" ]; then
        $DRY || cp -n "${LANMOUSE_SRC}/lan-mouse.pem" "${HOME}/.config/lan-mouse/" 2>/dev/null || true
    fi
    if [ ! -f "${HOME}/.config/lan-mouse/config.toml" ] || ! $DRY; then
        $DRY || cp "${LANMOUSE_SRC}/config.${MACHINE}.toml" "${HOME}/.config/lan-mouse/config.toml"
        ok "~/.config/lan-mouse/config.toml (desde config.${MACHINE}.toml)"
    else
        ok "~/.config/lan-mouse/config.toml (ya existe)"
    fi
else
    warn "no existe ${LANMOUSE_SRC}/config.${MACHINE}.toml"
fi

header "Resumen"
echo "  symlinks aplicados: $LINKED"
echo "  backups creados:    $BACKED"
echo "  omitidos:           $SKIPPED"
$DRY && echo "  (modo --dry: nada se modifico)"
echo ""

# ── Verificacion: symlinks rotos que apunten al repo ───────────
header "Verificacion"
broken=0
while IFS= read -r l; do
    tgt="$(readlink "$l")"
    case "$tgt" in
        "$HOME/dotfiles"/*) err "symlink roto: $l -> $tgt"; broken=$((broken+1)) ;;
    esac
done < <(
    find "${HOME}/.config" "${HOME}/.local/bin" "${HOME}/.config/Code/User" "${HOME}/.local/share/applications" -maxdepth 1 -xtype l 2>/dev/null
    find "${HOME}/.local/share/icons" -xtype l 2>/dev/null
)
[ "$broken" -eq 0 ] && ok "Sin symlinks rotos hacia el repo." || err "$broken symlink(s) roto(s)."
exit 0
