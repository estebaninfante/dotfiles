local theme = require("base.theme")
local spaces = require("base.workspaces")

local HOME = os.getenv("HOME")

-- Resuelve la IMAGEN de fondo del overview apuntando SIEMPRE a la misma fuente
-- unica que el escritorio (~/.local/state/omarchy/current/background, el symlink
-- que escribe `omarchy theme bg set` y sigue el hook theme-set + sync-wallpaper).
-- Con Wallpaper Engine (source=video) usa el frame PNG que captura
-- wallpaper-switch.sh del mismo wallpaper, asi el desktop (video en vivo) y la
-- grilla (frame del mismo efecto) comparten un solo wallpaper.
local function read_trim(path)
    local f = io.open(path, "r")
    if not f then return nil end
    local s = f:read("*a") or ""
    f:close()
    return (s:match("^%s*(.-)%s*$"))
end

-- El plugin cachea la textura por STRING de ruta: si le pasamos el symlink, la
-- primera carga fallida (symlink roto al parsear) queda cacheada y el overview
-- pinta negro para siempre. Resolvemos al path real (readlink -f) para que cada
-- fondo nuevo sea una ruta distinta y la cache se invalide sola.
local function resolve_image(path)
    if not path then return nil end
    local f = io.popen("readlink -f -- " .. string.format("%q", path) .. " 2>/dev/null")
    if not f then return path end
    local resolved = (f:read("*a") or ""):match("^%s*(.-)%s*$")
    f:close()
    if resolved ~= "" and io.open(resolved, "r") then return resolved end
    return path
end

local bg_link     = HOME .. "/.local/state/omarchy/current/background"
local bg_source   = read_trim(HOME .. "/.config/wallpaper-source") or "static"
local bg_id       = read_trim(HOME .. "/.config/wallpaper-current") or ""
local bg_frame    = (bg_id ~= "") and (HOME .. "/.cache/wallpaper-frames/" .. bg_id .. ".png") or nil
-- Se pasa el SYMLINK, no la ruta resuelta: el plugin resuelve y cachea por
-- (ruta real + mtime + tamano) en cada apertura, y asi un cambio de wallpaper
-- (que reapunta el symlink) se ve al abrir el overview sin reload. Resolviendo
-- aca, el plugin se quedaba con la ruta vieja y se veian dos wallpapers.
local bg_image    = bg_link
if bg_source == "video" and bg_frame and io.open(bg_frame, "r") then
    bg_image = bg_frame
end
-- Si el resuelto no existe (symlink roto/refresco), cae al negro del tema.
if not io.open(bg_image, "r") then
    bg_image = HOME .. "/.config/omarchy/backgrounds/black/amoled-black.png"
end

-- IMPORTANT: never call hl.plugin.load(...) from Lua config code.
-- Doing so re-enters Hyprland's plugin-load pass (handlePluginLoads -> reload
-- -> parse config -> hl.plugin.load again -> ...), which recurses until the
-- stack overflows and the session dies with a SIGSEGV before it is up.
-- Load it out-of-process instead; .local/bin/hyprexpo-load.sh is idempotent
-- and no-ops when hyprexpo is already loaded.
hl.exec_cmd(HOME .. "/.local/bin/hyprexpo-load.sh")

-- Grilla PLANA: el overview se comporta como el de Windows+Tab (o el de
-- Hyprland nativo): los workspaces se ven derechos, sin tilt/perspectiva, sin
-- lente de pez y sin vineta. Con la pantalla vertical el tilt deformaba los
-- previews (cada tile quedaba en trapecio) y la lente curvaba los bordes.
-- Poniendo esto en true vuelve la grilla 3D del fork (threed_tilt/fisheye/
-- radius/glow de abajo); el resto de la config es la misma.
local EXPO_3D = false

local style = {
    hover_select_enable = 1,
    hover_select_delay = 350,
    edge_passthrough = 2,
    -- Huecos pensados para la etiqueta de arriba: con 40 de margen externo la
    -- fila de arriba usa la franja que deja la barra, y con 22 entre filas la
    -- pestaña entra en la unión sin tapar la miniatura de al lado.
    gaps_in = 22,
    gaps_out = 40,
    -- UN SOLO marco: el del tile al que vas a caer. Antes el espacio actual y
    -- el seleccionado llevaban los dos el mismo naranja de 3 px, así que dos
    -- tiles vecinos se cruzaban en el borde y el marco del anterior quedaba
    -- dando vueltas cuando la selección se movía (reporte del usuario,
    -- 28/11). Ahora el actual no lleva marco y el hover tampoco: lo que marca
    -- la selección es el outline fino + el tamaño + la etiqueta naranja.
    border_width = 2,
    border_current = "rgba(00000000)",
    border_hover = "rgba(00000000)",
    border_focus = "rgba(ff8a00ff)",
    bg_col = theme.color("darker_background", "#0e160e"),
    border_default = "rgba(00000000)",
    -- Esquinas rectas: la grilla se lee como pestañas de workspace, no como
    -- tarjetas redondeadas (0 = sin radio en el modo plano y en el borde).
    tile_rounding = 0,
    -- UN SOLO WALLPAPER para desktop y overview: el plugin pinta su backdrop con
    -- la MISMA imagen canonica (o el frame del wallpaper de video). Se uso
    -- background_transparent = 1 (capa BACKGROUND real del compositor) pero hoy la
    -- sesion viva renderiza la grilla SIN tiles en ese modo (0-diff con kb_focus;
    -- con backdrop interno se ve grilla+previews, verificado con grim). Si se
    -- restaura el modo transparente, poner 1 aqui y borrar el resolver de arriba.
    background_image = bg_image,
    background_dim = 0,
    background_transparent = 0,
    threed_enable = 1,
    threed_tilt = 15,
    threed_yaw = 0,
    threed_distance = 1.3,
    -- Radio (en UV) de las miniaturas en 3D. 0 = rectas, igual que el modo plano.
    threed_radius = 0,
    -- 1 = el borde sigue la esquina redondeada de la miniatura; 0 = borde recto
    threed_border_round = 0,
    threed_flip_v = 0,
    -- Sin lente de pez: la grilla se ve plana en los bordes (0 = sin barril).
    threed_fisheye = 0,
    threed_fisheye_pow = 2,
    glass_glow_enable = 0,
    glass_glow = 0.7,
    -- Selección: sin marco en el espacio actual, la señal es el outline fino
    -- (2 px) + este crecimiento corto. Se queda en 6% a propósito: con gaps_in
    -- de 16 px, crecer más hace que el tile invada al vecino y los bordes
    -- vuelvan a cruzarse, que es justo lo que se sacó.
    hover_scale = 1.02,
    focus_scale = 1.06,
    slide_enable = 0,
    slide_amount = 0.16,
}

if hl.plugin.hyprexpo ~= nil then
    local config = {
        columns = 3,
        rows = 3,
        -- Grilla ADAPTATIVA: sólo workspaces con ventanas; la forma la calcula
        -- el plugin (ceil(sqrt(n))). Así entran las ventanas del asiento (slots
        -- 11..16, ver agent-seat-slots) sin fijar un 4x4 ni mover reglas.
        dynamic_grid = 1,
        fill_gaps = 0,
        skip_empty = 0,
        max_workspace = 36,
        gaps_in = style.gaps_in,
        gaps_out = style.gaps_out,
        bg_col = style.bg_col,
        wallpaper_bg = 1,
        border_width = style.border_width,
        border_color = style.border_default,
        border_color_current = style.border_current,
        border_color_focus = style.border_focus,
        border_color_hover = style.border_hover,
        tile_rounding = style.tile_rounding,
        -- La grilla de cada pantalla se ancla en SU primer espacio (1 en la
        -- interna, 28 en la externa cuando hay dos). max_workspace es el tope
        -- global: 36 = 28 + 8, si no la grilla de la externa se vacía.
        workspace_method = spaces.workspace_method(),
        -- Etiquetas: en modo dinámico hyprexpo usa el NOMBRE del workspace, así
        -- que los slots del asiento se ven como "󰚩 chromium · agente" (los
        -- workspaces sin nombre muestran su número).
        label_enable = 1,
        label_show = "always",
        label_text_mode = "name",
        show_workspace_names = 1,
        show_workspace_numbers = 0,
        -- Pestaña arriba a la izquierda, ajustada al texto. El default del
        -- plugin (círculo al centro) tapaba la ventana y cortaba nombres largos
        -- como "▸ dsh · clic en «Llamada»".
        label_position = "top-left",
        label_bg_shape = "rounded",
        label_offset_x = 10,
        label_offset_y = 10,
        label_font_size = 13,
        label_padding = 4,
        label_bg_enable = 1,
        label_bg_color = 0xCC0D0F13,
        label_bg_rounding = 9,
        label_color_default = 0xFFE8E8E8,
        label_color_hover = 0xFFFFC78A,
        label_color_focus = 0xFFFF8A00,
        label_color_current = 0xFFFF8A00,
        -- 0: sin fade escalonado de los tiles al abrir (se sentía como un
        -- parpadeo). La animación de zoom/curva de apertura sigue igual.
        animate_entry = 0,
        keynav_enable = 1,
    }
    -- Orden numpad (1 abajo a la izquierda) y curva de apertura: son del
    -- overview, no del modo 3D, asi que valen en los dos.
    config.reverse_rows = 1
    config.animation = "specialWorkspace"
    -- LIENZO: la grilla es una ventana 3x3 de un plano de celdas que crece en
    -- cualquier direccion. Con el joystick/teclado, empujar al borde agrega la
    -- celda y el workspace nace recien al caer (kb_confirm). Los asientos se
    -- guardan por monitor en ~/.local/state/hyprexpo/canvas.conf.
    -- Con canvas_grow=1 (abajo) la apertura NO usa ese plano: arma un layout
    -- compacto con el set y lo que sobra. El lienzo navegable sigue aca para
    -- cuando canvas_grow=0.
    -- Se cablea solo si el .so cargado conoce la clave (si no, unknown-key en
    -- hyprctl configerrors hasta reiniciar Hyprland). Apagar: canvas_grid=0 +
    -- `hyprctl reload` (no hace falta reiniciar).
    if hl.get_config("plugin:hyprexpo:canvas_grid") ~= nil then
        config.canvas_grid = 1
    end
    -- CRECIMIENTO COMPACTO: el set de 9 queda quieto en su 3x3 y la grilla se
    -- agranda sola (una fila por tanda de asientos de agente, debajo del set)
    -- sólo cuando hay workspaces que sobran. No hay area de lienzo vacia de
    -- mas: la vista se ancla en el set y crece lo que necesita. El alto tope
    -- sale de la pantalla (tile de 150 px como minimo).
    -- Como el plugin lee estas claves en CADA apertura, después del primer .so
    -- cambiar columns / rows / canvas_grow es `hyprctl keyword` (o editar acá +
    -- `hyprctl reload`): no pide compilar ni reiniciar Hyprland.
    if hl.get_config("plugin:hyprexpo:canvas_grow") ~= nil then
        config.canvas_grow = 1
    end
    -- UN SOLO WALLPAPER: el overview pinta el mismo archivo canonico que el
    -- escritorio y los tiles se capturan sin wallpaper, asi que se ve una sola
    -- imagen. Ojo: NO va dentro del bloque 3D, es lo que habilita el
    -- CTransparentTileGuard (tiles sin fondo).
    -- El .so resuelve el symlink y cachea por mtime+tamano, asi que un cambio de
    -- wallpaper se ve en la proxima apertura sin reload (antes quedaba cacheada la
    -- imagen vieja y se veian dos wallpapers distintos).
    -- Fondo por pantalla: lo empuja sync-wallpaper.sh desde
    -- ~/.config/hypr/wallpaper-monitors.conf a la opción
    -- background_image_monitors (mismo archivo que hyprpaper en esa salida). Acá
    -- solo va el canónico, que es el fallback de las pantallas sin línea propia.
    config.background_image = style.background_image
    config.background_dim = style.background_dim
    if hl.get_config("plugin:hyprexpo:background_transparent") ~= nil then
        config.background_transparent = style.background_transparent
    end

    if EXPO_3D then
        config.threed_enable = style.threed_enable
        config.threed_tilt = style.threed_tilt
        config.threed_yaw = style.threed_yaw
        config.threed_distance = style.threed_distance
        config.threed_radius = style.threed_radius
        if hl.get_config("plugin:hyprexpo:threed_border_round") ~= nil then
            config.threed_border_round = style.threed_border_round
        end
        config.threed_flip_v = style.threed_flip_v
        config.threed_fisheye = style.threed_fisheye
        config.threed_fisheye_pow = style.threed_fisheye_pow
        config.glass_glow_enable = style.glass_glow_enable
        config.glass_glow = style.glass_glow
        config.hover_select_enable = style.hover_select_enable
        config.hover_select_delay = style.hover_select_delay
        config.edge_passthrough = style.edge_passthrough
        config.slide_enable = style.slide_enable
        config.slide_amount = style.slide_amount
    end
    -- Selección animada (vale en plano y en 3D): el tile al que vas a caer crece
    -- focus_scale y el que tiene el puntero crece hover_scale. focus_scale es
    -- clave nueva: se cablea sólo si el .so la conoce (si no, unknown-key).
    config.hover_scale = style.hover_scale
    if hl.get_config("plugin:hyprexpo:focus_scale") ~= nil then
        config.focus_scale = style.focus_scale
    end
    -- Etiqueta ARRIBA del tile (en el hueco, no encima de la ventana) y sólo
    -- para espacios con ventanas: las celdas vacías del lienzo no muestran
    -- número ni nombre, sólo su outline fino gris ("acá podés caer").
    if hl.get_config("plugin:hyprexpo:label_above") ~= nil then
        config.label_above = 1
        config.label_above_gap = 6
        config.label_skip_empty = 1
        config.border_color_empty = "rgba(c8c8c840)"
        config.border_width_empty = 1
    end
    if hl.get_config("plugin:hyprexpo:keep_layers") ~= nil then
        config.keep_layers = 1
    end
    if hl.get_config("plugin:hyprexpo:block_pointer_lock") ~= nil then
        config.block_pointer_lock = 1
    end
    -- Grilla de workspaces tambien con el layout scrolling (vertical en el desktop),
    -- no la vista nativa por columnas. Ver monitors.lua.
    if hl.get_config("plugin:hyprexpo:scrolling_overview") ~= nil then
        config.scrolling_overview = 0
    end
    hl.config({ plugin = { hyprexpo = config } })

    -- Enchufar/desenchufar la vertical cambia qué pantalla es dueña de qué set:
    -- la grilla se re-ancla sin reload (el plugin lee el valor al abrir).
    local function reanchor()
        hl.config({ plugin = { hyprexpo = { workspace_method = spaces.workspace_method() } } })
    end
    hl.on("monitor.added", reanchor)
    hl.on("monitor.removed", reanchor)
end

-- Curva de apertura/cierre de la grilla (traída del desktop): ease-out más
-- plano al principio, así se ven los pasos intermedios del zoom.
hl.curve("expoOpen", {
    type = "bezier",
    points = { { 0.22, 0.61 }, { 0.36, 1.0 } }
})
hl.animation({
    leaf = "specialWorkspace",
    enabled = true,
    speed = 4,
    bezier = "expoOpen"
})

return {
    threed = EXPO_3D,
    available = hl.plugin.hyprexpo ~= nil,
}
