local variables = require("base.variables")
local modes = require("base.modes")
local hyprexpo = require("plugins.hyprexpo")
-- 9 espacios por pantalla: acá todo se razona con el índice LOCAL 1..9 y
-- base.workspaces lo traduce al id real de la pantalla con foco. Ver ese archivo.
local spaces = require("base.workspaces")
-- ¿La grilla tiene tile de este workspace? Con `dynamic_grid = 1` sólo los
-- espacios CON ventanas lo tienen. Ver base/expo-tile.lua.
local expo_tile = require("base.expo-tile")
local function grilla_tiene_tile(id)
    if id == nil then return false end
    local ok, windows = pcall(hl.get_workspace_windows, id)
    if not ok then return true end
    return expo_tile.tiene_tile(windows)
end

local main_mod = variables.main_mod
local ws_keys = variables.workspace_keys
local EXPO_3D = hyprexpo.threed
local plugin = hl.plugin.hyprexpo

local expo_focus
local expo_select
local expo_ui_toggle
local expo_fly_super_up

hl.bind(main_mod .. " + Y", function() expo_ui_toggle() end)

if plugin ~= nil then
    -- Un paso de navegación dentro de la grilla, en RELACIÓN a la selección
    -- actual: cada tecla mueve la selección un tile, no salta a un número.
    -- La diagonal es UN paso del plugin ("down-right"): en el lienzo cae en la
    -- celda diagonal de una sola vez. Si el .so cargado todavía no conoce las
    -- diagonales, se cae al recorrido en L (vertical y después horizontal).
    local function expo_move(dx, dy)
        local vertical = dy < 0 and "up" or (dy > 0 and "down" or nil)
        local horizontal = dx < 0 and "left" or (dx > 0 and "right" or nil)
        if vertical and horizontal then
            if pcall(plugin.kb_focus, vertical .. "-" .. horizontal) then return end
        end
        if vertical then plugin.kb_focus(vertical) end
        if horizontal then plugin.kb_focus(horizontal) end
    end

    -- Teclado numérico: 1 abajo-izquierda, 5 centro, 9 arriba-derecha.
    -- El salto ABSOLUTO por número ya no servía: con `dynamic_grid = 1` la
    -- grilla sólo tiene los espacios CON ventanas, así que "1" no era el primer
    -- tile de la grilla sino el espacio 1 (otro tile, o ninguno).
    local EXPO_PASOS = {
        ["1"] = { dx = -1, dy =  1 },  -- abajo-izquierda
        ["2"] = { dx =  0, dy =  1 },  -- abajo
        ["3"] = { dx =  1, dy =  1 },  -- abajo-derecha
        ["4"] = { dx = -1, dy =  0 },  -- izquierda
        ["6"] = { dx =  1, dy =  0 },  -- derecha
        ["7"] = { dx = -1, dy = -1 },  -- arriba-izquierda
        ["8"] = { dx =  0, dy = -1 },  -- arriba
        ["9"] = { dx =  1, dy = -1 },  -- arriba-derecha
    }

    -- Una tecla del submapa se ata tres veces: sola, con Súper apretado (hold)
    -- y en minúscula. La minúscula sólo si es OTRA tecla: en los números sería
    -- el mismo bind repetido.
    local function expo_bind(tecla, fn)
        hl.bind(tecla, fn)
        hl.bind(main_mod .. " + " .. tecla, fn)
        local minuscula = string.lower(tecla)
        if minuscula ~= tecla then hl.bind(minuscula, fn) end
    end

    hl.define_submap("hyprexpo", function()
        hl.bind("left",  function() plugin.kb_focus("left")  end, { repeating = true })
        hl.bind("right", function() plugin.kb_focus("right") end, { repeating = true })
        hl.bind("up",    function() plugin.kb_focus("up")    end, { repeating = true })
        hl.bind("down",  function() plugin.kb_focus("down")  end, { repeating = true })
        hl.bind("RETURN", function() plugin.kb_confirm() end)
        -- Ventanas dentro del espacio enfocado (lo mismo que la cruceta del
        -- mando): TAB avanza, SHIFT+TAB retrocede. Al confirmar, cae en el
        -- espacio con esa ventana enfocada.
        if plugin.kb_win ~= nil then
            hl.bind("TAB", function() plugin.kb_win("next") end)
            hl.bind("SHIFT + TAB", function() plugin.kb_win("prev") end)
            -- Mover la ventana elegida al espacio vecino en esa dirección
            -- (lo mismo que ZR + cruceta en el mando).
            if plugin.kb_movewin ~= nil then
                for _, destino in ipairs({ "left", "right", "up", "down" }) do
                    hl.bind("SHIFT + " .. destino, function() plugin.kb_movewin(destino) end)
                end
            end
        end
        hl.bind(main_mod .. " + Y", function() expo_ui_toggle() end)
        -- Números y teclas de workspace: cada tecla es un paso en su dirección
        -- (8 y C = arriba, 2 y W = abajo, etc.). Se atan juntos porque son el
        -- mismo movimiento: el número es la forma "teclado numérico" y la letra
        -- la forma "tecla de espacio".
        for numero, paso in pairs(EXPO_PASOS) do
            local mover = function() expo_move(paso.dx, paso.dy) end
            expo_bind(numero, mover)
            expo_bind(ws_keys[tonumber(numero)], mover)
        end
        -- 5 / T = confirmar: el centro del teclado numérico es "elegir éste".
        expo_bind("5", function() plugin.kb_confirm() end)
        expo_bind(ws_keys[5], function() plugin.kb_confirm() end)
        -- S (índice 10) sigue ABSOLUTA: es el espacio especial (leia), no un
        -- lugar de la grilla, así que no tiene dirección.
        expo_bind(ws_keys[10], function() expo_select(10) end)
        -- PrintScreen dentro de la grilla NO se ata acá: los binds por nombre de
        -- este submap no disparan (la tabla del submap no se consulta y el
        -- catchall resetea), así que el atajo se atiende en el evento de teclado
        -- de más abajo, que además cambia el submap antes de congelar. Los
        -- modificadores sí siguen acá: cierran la grilla y capturan normal.
        local function capture_and_close(cmd)
            return function()
                if plugin ~= nil then plugin.expo("close") end
                hl.exec_cmd(cmd)
            end
        end
        hl.bind("SHIFT + Print", capture_and_close("~/.local/bin/capture-menu record"))
        hl.bind("CTRL + Print", capture_and_close("~/.local/bin/shot -s"))
        hl.bind("CTRL + SHIFT + Print", capture_and_close("~/.local/bin/shot -s full"))
        hl.bind(main_mod .. " + Print", capture_and_close("~/.local/bin/shot active"))
        hl.bind(main_mod .. " + SHIFT + Print", capture_and_close("~/.local/bin/shot -e"))

        hl.bind("catchall", function() hl.dispatch(hl.dsp.submap("reset")) end)
    end)
end

local reset_ws_style
local expo_fly

local EXPO_HOLD_MS = 350
local SUPER_KEYCODES = { [133] = true, [134] = true }

local expo_hold = {
    timer      = nil,
    super_down = false,
    suppressed = false,
    open       = false,
    -- Se eligió un workspace desde la grilla del hold: al soltar Súper NO hay
    -- que cancelar el viaje (antes el cancel se comía el salto).
    selected   = false,
}

local function expo_hold_cancel_timer()
    if expo_hold.timer then
        expo_hold.timer:set_enabled(false)
        expo_hold.timer = nil
    end
end

local function expo_hold_close()
    expo_hold_cancel_timer()
    if expo_hold.open then
        expo_hold.open = false
        if expo_fly then expo_fly.deliberate = false end
        -- Si ya elegiste un workspace desde la grilla, el viaje está en curso:
        -- cancelar acá lo abortaba y la grilla quedaba pegada.
        if plugin ~= nil and not expo_hold.selected then
            plugin.expo("cancel")
        end
    end
    expo_hold.selected = false
end

-- moonlight.lua lo llama al entrar en modo streaming: si el overview quedó
-- abierto, se cierra antes de que los atajos vayan a la máquina remota.
modes.close_overview = function()
    if plugin ~= nil then
        plugin.expo("cancel")
    end
    expo_hold.open = false
    expo_hold_cancel_timer()
    if expo_fly then
        expo_fly.open = false
        expo_fly.sel = nil
        expo_fly.want = nil
        expo_fly.pending = false
        expo_fly.deliberate = false
    end
end

-- Abrir la grilla MANTENIENDO Super. El conflicto con lan-mouse (el puntero se iba a
-- la otra maquina) venia del GRAB de teclado que Hyprland arma mientras hay una tecla
-- apretada con binds activos: al entrar en la grilla se suelta abajo
-- `binds:disable_keybind_grabbing` (igual que hace moonlight.lua) y la captura de
-- lan-mouse deja de pelearse. Ver el hook de submap.
local EXPO_HOLD_ENABLED = true

-- ¿Esta maquina esta reenviando el puntero a la otra por lan-mouse? Con el teclado
-- conectado aca y el puntero en el peer, el hold de Super se ve en LAS DOS maquinas
-- (el hook de teclado de abajo corre antes del inhibidor de atajos de lan-mouse, por
-- eso SUPER+Y no se duplica pero el hold si): sin este chequeo las dos abren su
-- grilla y aparecen dos cursores. Solo abre la maquina donde esta el puntero.
--
-- Criterio: lan-mouse (backend layer-shell) pone su capa "LAN Mouse Sharing" en
-- keyboard_interactivity EXCLUSIVE en grab() y la vuelve a NONE en ungrab(), asi que
-- interactivity == 1 es exactamente "estoy capturando y reenviando". NO sirven
-- `lan-mouse cli list` (active = cliente habilitado, true en los dos lados) ni la
-- posicion del cursor (block_pointer_lock del fork impide que el lock lo congele).
local function lan_mouse_forwarding()
    local ok, layers = pcall(hl.get_layers)
    if not ok or type(layers) ~= "table" then return false end
    for _, layer in ipairs(layers) do
        if layer.namespace == "LAN Mouse Sharing" and layer.interactivity == 1 then
            return true
        end
    end
    return false
end

local function expo_hold_arm()
    if not EXPO_HOLD_ENABLED then
        return
    end
    if lan_mouse_forwarding() then
        return
    end
    -- Streameando, el hold de Súper es del sistema remoto.
    if modes.streaming then
        return
    end
    if expo_hold.suppressed or expo_hold.open or plugin == nil then
        return
    end
    expo_hold_cancel_timer()
    expo_hold.timer = hl.timer(function()
        expo_hold.timer = nil
        if expo_hold.super_down and not expo_hold.suppressed and not expo_hold.open
            and not lan_mouse_forwarding() then
            reset_ws_style()
            expo_hold.open = true
            if expo_fly then expo_fly.deliberate = true end
            plugin.expo("on")
        end
    end, { timeout = EXPO_HOLD_MS, type = "oneshot" })
end

if plugin ~= nil then
    hl.on("input.keyboard.key", function(keycode, _time, state)
        local is_super = SUPER_KEYCODES[keycode] == true
        if state == 0 then
            if is_super then
                expo_hold.super_down = false
                expo_hold_close()
                expo_hold.suppressed = false
                if expo_fly_super_up then expo_fly_super_up() end
            end
        else
            if is_super then
                if state == 1 then
                    expo_hold.super_down = true
                    expo_hold.suppressed = false
                    expo_hold.selected = false
                    expo_hold_arm()
                end
            elseif expo_hold.super_down then
                expo_hold.suppressed = true
                expo_hold_cancel_timer()
            end
        end
    end)

    -- PrintScreen es SIEMPRE una captura, en cualquier parte del sistema y en
    -- cualquier estado: congela la pantalla tal como está en ese instante
    -- (escritorio, grilla abierta o grilla a medio abrir) y abre capture-menu
    -- sobre esa foto. No depende de que la grilla ya esté puesta.
    --
    -- El evento de teclado corre antes del despacho de binds, y el submap de
    -- paso (`captura-grilla`) es lo que evita dos cosas: que el catchall de
    -- hyprexpo resetee y tire la grilla al piso mientras grim la congela, y que
    -- el bind global de Print dispare una segunda captura.
    local PRINT_KEYCODE = 107 -- XKB KEY_SYSRQ = evdev 99 + 8
    hl.define_submap("captura-grilla", function()
        -- Bind vacío: un submap sin binds no se puede activar. Además se come la
        -- tecla si la tabla del submap llegara a estar viva.
        hl.bind("Print", function() end)
    end)
    local function captura_pantalla()
        local prev = hl.get_current_submap()
        if prev == "captura-grilla" or prev == "hyprexpo" then prev = "default" end
        -- Frena el hold de Súper: si no, la grilla termina de abrirse DESPUÉS
        -- del congelado y aparece encima del overlay (reporte del usuario: con
        -- Súper apretado "no pasaba nada" y la grilla salía al rato).
        expo_hold_cancel_timer()
        expo_hold.suppressed = true
        expo_hold.open = false
        if expo_fly then
            if expo_fly.commit then expo_fly.commit:set_enabled(false); expo_fly.commit = nil end
            expo_fly.open = false
            expo_fly.sel = nil
            expo_fly.want = nil
            expo_fly.pending = false
            expo_fly.deliberate = false
        end
        hl.dispatch(hl.dsp.submap("captura-grilla"))
        -- Sin animaciones el overview se va de una. Con la animación de cierre
        -- (~300 ms) la grilla se ve caer encima del overlay y da la sensación de
        -- que la captura tarda, aunque la foto ya esté congelada (reporte del
        -- usuario, 01/12). Se prenden de nuevo en cuanto terminó el cierre.
        hl.config({ animations = { enabled = false } })
        hl.exec_cmd("~/.local/bin/grid-shot '" .. prev .. "'")
        hl.timer(function()
            hl.config({ animations = { enabled = true } })
        end, { timeout = 500, type = "oneshot" })
        -- Red de seguridad: si grid-shot no llega a devolver el submap, el
        -- teclado no queda encerrado en el submap de paso. `default` sólo se
        -- alcanza con `reset`; no es un submap registrado al que se pueda saltar.
        hl.timer(function()
            if hl.get_current_submap() == "captura-grilla" then
                hl.dispatch(hl.dsp.submap(prev == "default" and "reset" or prev))
            end
        end, { timeout = 2500, type = "oneshot" })
    end
    -- Expuestas para scripts y para reproducir el flujo sin teclado:
    -- `hyprctl eval 'cierra_grilla()'` (lo usa grid-shot), `'abre_grilla()'` y
    -- `'captura_pantalla()'` (lo mismo que apretar Print, en cualquier estado).
    -- Van por eval porque la forma legacy `hyprctl dispatch <dispatcher> <args>`
    -- con config Lua interpreta los argumentos como código, y el plugin no tiene
    -- dispatcher Lua para expo.
    _G.cierra_grilla = function() if plugin ~= nil then pcall(plugin.expo, "close") end end
    _G.abre_grilla = function() if plugin ~= nil then pcall(plugin.expo, "open") end end
    _G.captura_pantalla = captura_pantalla
    _G.captura_grilla = captura_pantalla
    hl.on("input.keyboard.key", function(keycode, _time, state)
        if state ~= 1 then return end
        if keycode ~= PRINT_KEYCODE then return end
        captura_pantalla()
    end)

    hl.on("keybinds.submap", function(name)
        hl.config({ input = { follow_mouse = name == "hyprexpo" and 0 or 1 } })
        -- Sin grabbing de teclado mientras la grilla esta abierta: con Super apretado
        -- (hold) el grab hacia que lan-mouse soltara la captura y el puntero se fuera
        -- a la otra maquina. Es el mismo remedio que usa moonlight.lua para el stream.
        hl.config({ binds = { disable_keybind_grabbing = name == "hyprexpo" } })

        if name ~= "hyprexpo" then
            if expo_hold.open then expo_hold.open = false end
            if expo_fly then
                if expo_fly.commit then expo_fly.commit:set_enabled(false); expo_fly.commit = nil end
                expo_fly.open = false
                expo_fly.sel = nil
                expo_fly.want = nil
                expo_fly.pending = false
                expo_fly.deliberate = false
            end
        end
    end)
end

local EXPO_MODE = "release"
local EXPO_POLL_MS = 25
-- Cuánto se deja correr la apertura antes de commitear el tile elegido. Chico a
-- propósito: el commit retargetea la animación en vuelo, así el viaje es UN
-- movimiento (antes 320 ms = la grilla se desplegaba, quedaba quieta y recién
-- después caía: dos movimientos y ~720 ms de espera).
local EXPO_FLY_MS = 80
local EXPO_PEEK_ZOOM = 2.65
local EXPO_IDLE_MS = 1200
local EXPO_CLOSE_TICKS = 17
expo_fly = {
    open       = false,
    sel        = nil,
    want       = nil,
    pending    = false,
    busy       = 0,
    poll       = nil,
    commit     = nil,
    deliberate = false,
}

local function ws_grid_index(n)
    n = ((n - 1) % 9) + 1
    local col             = (n - 1) % 3
    local row_from_bottom = math.floor((n - 1) / 3)
    return (2 - row_from_bottom) * 3 + col
end

local fly_goto, fly_commit_now, fly_schedule_commit, fly_poll_step, ensure_poll, fly_open_and_go, fly_abort, salto_sin_tile

fly_goto = function(target)
    if not expo_fly.open then return end
    local t      = ws_grid_index(target)
    local sel    = expo_fly.sel or t
    local cx, cy = sel % 3, math.floor(sel / 3)
    local tx, ty = t % 3, math.floor(t / 3)
    local dirx   = tx > cx and "right" or "left"
    local diry   = ty > cy and "down" or "up"
    for _ = 1, math.abs(tx - cx) do plugin.kb_focus(dirx) end
    for _ = 1, math.abs(ty - cy) do plugin.kb_focus(diry) end
    expo_fly.sel = t
end

fly_commit_now = function()
    if not expo_fly.open then return end
    if expo_fly.commit then expo_fly.commit:set_enabled(false); expo_fly.commit = nil end
    -- Por NÚMERO de workspace (id real), no por índice visible: con
    -- `dynamic_grid = 1` la grilla sólo tiene los espacios CON ventanas, así que
    -- la posición visible no coincide con el número (antes kb_selecti elegía otro
    -- tile o fallaba en silencio).
    local destino = expo_fly.want and (spaces.to_global(expo_fly.want) or expo_fly.want) or nil
    local aterrizo
    if destino ~= nil then
        aterrizo = pcall(plugin.kb_selectn, destino)
    else
        aterrizo = pcall(plugin.kb_confirm)
    end
    if not aterrizo then
        -- El plugin falló: cerrar la grilla a mano o el zoom del peek queda
        -- aplicado (las ventanas se ven ~1.3x y colgando fuera de la pantalla).
        pcall(plugin.expo, "cancel")
        if destino ~= nil then
            hl.dispatch(hl.dsp.focus({ workspace = tostring(destino) }))
        end
    end
    expo_fly.open       = false
    expo_fly.sel        = nil
    expo_fly.busy       = EXPO_CLOSE_TICKS
    expo_fly.deliberate = false
    ensure_poll()
end

fly_schedule_commit = function()
    if expo_fly.commit then expo_fly.commit:set_enabled(false) end
    local delay = EXPO_FLY_MS
    expo_fly.commit = hl.timer(function()
        expo_fly.commit = nil
        fly_commit_now()
    end, { timeout = delay, type = "oneshot" })
end

expo_fly_super_up = function()
    if expo_fly.deliberate then
        fly_commit_now()
    end
end

ensure_poll = function()
    if not expo_fly.poll then
        expo_fly.poll = hl.timer(fly_poll_step, { timeout = EXPO_POLL_MS, type = "repeat" })
    end
end

fly_poll_step = function()
    if expo_fly.busy > 0 then
        expo_fly.busy = expo_fly.busy - 1
        if expo_fly.busy == 0 and expo_fly.pending then
            local n = expo_fly.want
            expo_fly.pending = false
            if n then fly_open_and_go(n) end
        end
    end
    if not expo_fly.open and not expo_fly.pending and expo_fly.busy == 0 and expo_fly.poll then
        expo_fly.poll:set_enabled(false)
        expo_fly.poll = nil
    end
end

fly_open_and_go = function(n)
    -- Espacio sin ventanas: no hay tile donde caer (grilla dinámica). Ahí no se
    -- abre la grilla, se salta derecho. Ver salto_sin_tile.
    local destino = spaces.to_global(n) or n
    if not grilla_tiene_tile(destino) then
        salto_sin_tile(destino)
        return
    end
    local cur = spaces.local_of(hl.get_active_workspace())
    -- Vuelo en UN solo movimiento: abrir en "peek" (la grilla entra un poco más
    -- grande que la pantalla, o sea el escritorio actual se aleja apenas) y a los
    -- EXPO_FLY_MS commitear el tile elegido. El plugin re-apunta la MISMA
    -- animación de tamaño/posición (`applyCloseTarget`), así que no hay pausa
    -- entre "se despliega la grilla" y "cae al espacio". Con `expo("on")` la
    -- grilla se abría entera y recién después caía (dos movimientos).
    local peeked = plugin.peek and pcall(plugin.peek, EXPO_PEEK_ZOOM)
    if not peeked then plugin.expo("on") end
    expo_fly.open = true
    expo_fly.sel  = cur and ws_grid_index(cur) or nil
    expo_fly.want = n
    fly_goto(n)
    fly_schedule_commit()
end

fly_abort = function()
    if expo_fly.commit then expo_fly.commit:set_enabled(false); expo_fly.commit = nil end
    expo_fly.pending    = false
    expo_fly.want       = nil
    expo_fly.deliberate = false
    if expo_fly.open then
        plugin.expo("cancel")
        expo_fly.open = false
        expo_fly.sel  = nil
        expo_fly.busy = EXPO_CLOSE_TICKS
        ensure_poll()
    end
end

-- Volar a un espacio que NO tiene tile en la grilla (sin ventanas) no aterriza:
-- el plugin devuelve éxito igual, no cierra la grilla y el zoom del "peek" queda
-- aplicado (las ventanas se ven ~1.3x y colgando fuera de la pantalla) hasta que
-- se abre y cierra el overview. Así que ahí ni se abre: se cierra lo que haya y
-- se salta derecho. Bug del 2026-11-20 (video del space vacío).
salto_sin_tile = function(workspace)
    fly_abort()
    if plugin ~= nil then pcall(plugin.expo, "cancel") end
    hl.dispatch(hl.dsp.focus({ workspace = tostring(workspace) }))
end

expo_ui_toggle = function()
    reset_ws_style()
    if expo_hold.open then
        expo_hold.open = false
        expo_hold.suppressed = true
        expo_hold_cancel_timer()
        expo_fly.deliberate = true
        return
    end
    expo_fly.deliberate = true
    local was_open = expo_fly.open
    if expo_fly.commit then expo_fly.commit:set_enabled(false); expo_fly.commit = nil end
    expo_fly.open    = false
    expo_fly.sel     = nil
    expo_fly.want    = nil
    expo_fly.pending = false
    plugin.expo("toggle")
    if was_open then
        expo_fly.busy = EXPO_CLOSE_TICKS
        ensure_poll()
    end
end

_G.expo_ui_toggle = expo_ui_toggle

local cur_ws_id  = nil
local last_ws_id = nil
local ws_travel_guard = false
local function note_ws()
    -- En índice local: cambiar de pantalla sin cambiar de espacio no es viaje.
    local id = spaces.local_of(hl.get_active_workspace())
    if id ~= cur_ws_id then
        if cur_ws_id ~= nil and not ws_travel_guard then
            last_ws_id = cur_ws_id
        end
        cur_ws_id = id
    end
end
note_ws()
hl.on("workspace.active", note_ws)

local function expo_fly_back()
    if last_ws_id then
        expo_focus(last_ws_id)
    end
end

expo_select = function(i)
    -- Elegir desde la grilla del hold: el usuario ya decidió, así que el
    -- release de Súper no tiene que cancelar el viaje (era el bug: la grilla
    -- quedaba pegada o el salto se abortaba).
    if expo_hold.open then
        expo_hold.selected = true
        expo_hold.open = false
        expo_hold_cancel_timer()
    end
    if not EXPO_3D and plugin ~= nil then
        reset_ws_style()
        -- Por NÚMERO de workspace (id real de la pantalla), no por posición
        -- visible: con la grilla dinámica los tiles no están en orden 1..9, así
        -- que `kb_selecti(i)` elegía otro tile o fallaba.
        local gid = spaces.to_global(i) or i
        -- Sin tile (espacio sin ventanas) el plugin no cierra la grilla aunque
        -- devuelva éxito: se cierra a mano antes de elegir.
        if not grilla_tiene_tile(gid) then
            salto_sin_tile(gid)
            return
        end
        if pcall(plugin.kb_selectn, gid) then return end
        -- El workspace no está en la grilla (vacío, oculto en modo dinámico):
        -- cerrar la grilla y enfocarlo directo, sin quedar pegado.
        pcall(plugin.expo, "cancel")
        hl.dispatch(hl.dsp.focus({ workspace = tostring(gid) }))
        return
    end
    expo_focus(i)
end

expo_focus = function(i)
    reset_ws_style()
    local has_expo = plugin ~= nil

    -- La grilla vuela en la pantalla donde está el puntero: se le da el foco a esa
    -- pantalla antes de abrirla, porque Hyprland crea los espacios nuevos en el
    -- monitor enfocado. Sin esto, tocar SUPER+1 con el puntero en la laptop podía
    -- crear/mostrar el espacio en la vertical.
    local monitor = spaces.monitor_under_pointer()
    if monitor ~= nil then hl.dispatch(hl.dsp.focus({ monitor = monitor.name })) end

    local here = spaces.local_of(hl.get_active_workspace())

    -- El viaje (abrir la grilla, volar al espacio y cerrar sobre él) es la
    -- animación de hyprexpo para cambiar de espacio. Ya no depende de EXPO_3D:
    -- la grilla plana también vuela (antes caía a un cambio directo = slide).
    if not has_expo or i > 9 then
        fly_abort()
        local same = here ~= nil and here == i
        hl.dispatch(hl.dsp.focus({ workspace = same and "previous" or tostring(spaces.to_global(i)) }))
        return
    end

    if expo_fly.open then
        expo_fly.want = i
        fly_goto(i)
        fly_schedule_commit()
        return
    end

    if expo_fly.busy > 0 then
        if here ~= nil and here == i then
            return
        end
        -- El overview anterior todavía se está cerrando (closing == true) y
        -- kb_focus no anima en ese estado, por eso no se puede volar todavía.
        -- Antes se saltaba directo con kb_selectn (sin animación); ahora se
        -- encola el destino y, cuando el cierre termina, fly_poll_step reabre
        -- el expo y vuela hasta i, así también anima el salto siguiente.
        expo_fly.want = i
        expo_fly.pending = true
        ensure_poll()
        return
    end

    if not expo_fly.pending and here ~= nil and here == i then
        expo_fly_back()
        return
    end

    fly_open_and_go(i)
end

-- Expuesto para probar el viaje en caliente con `hyprctl eval` (misma prueba que
-- hicieron los 3D). No lo usa ningún bind.
_G.expo_focus = expo_focus
-- Para probar el hold con `hyprctl eval`: elegir un workspace desde la grilla y
-- verificar que el release de Súper no cancele el viaje.
_G.expo_select = expo_select
_G.expo_hold = expo_hold
_G.expo_hold_close = expo_hold_close

-- Para comandos de voz/dictado (Orión): mismo viaje animado que SUPER+N.
-- `_G.expo_paso(delta)` va al espacio relativo (+1 siguiente, -1 anterior) con
-- vuelta 1..9. Se calcula sobre el espacio de la PANTALLA DEL PUNTERO, que es la
-- misma que va a usar el viaje (con el monitor activo, si el foco estaba en la
-- otra pantalla el paso quedaba corrido).
_G.expo_paso = function(delta)
    delta = tonumber(delta) or 0
    local monitor = spaces.monitor_under_pointer()
    local current = monitor and monitor.active_workspace or hl.get_active_workspace()
    local here = spaces.local_of(current) or 1
    local target = ((here - 1 + delta) % spaces.SET_SIZE) + 1
    expo_focus(target)
end

local TRAVEL_SPEED = 4
local TRAVEL_FADE_PCT = 100

local function ws_id_for_index(idx)
    idx = ((idx % 9) + 9) % 9
    local col             = idx % 3
    local row_from_top    = math.floor(idx / 3)
    local row_from_bottom = 2 - row_from_top
    return row_from_bottom * 3 + col + 1
end

local function set_ws_style(vertical, up, linear)
    local pct   = TRAVEL_FADE_PCT .. "%"
    local style = "slidefade " .. pct
    local speed = TRAVEL_SPEED
    if vertical then
        style = up and ("slidefadevert top " .. pct) or ("slidefadevert bottom " .. pct)
        local mon = hl.get_active_monitor()
        if mon and mon.width and mon.width > 0 and mon.height then
            speed = TRAVEL_SPEED * (mon.height / mon.width)
        end
    end
    hl.animation({
        leaf    = "workspaces",
        enabled = true,
        speed   = speed,
        bezier  = linear and "linear" or "expoSmooth",
        style   = style,
    })
    return math.floor(speed * 100)
end

reset_ws_style = function()
    set_ws_style(false, false, false)
end

local ws_style_timer = nil
local function ws_style_revert_after(ms)
    if ws_style_timer then ws_style_timer:set_enabled(false) end
    ws_style_timer = hl.timer(function()
        ws_style_timer = nil
        reset_ws_style()
    end, { timeout = ms, type = "oneshot" })
end

local travel = { steps = {}, timer = nil, linear = false, origin = nil }

local function travel_stop()
    if travel.timer then
        travel.timer:set_enabled(false)
        travel.timer = nil
    end
    travel.steps = {}
    if travel.origin ~= nil then
        last_ws_id = travel.origin
        travel.origin = nil
    end
    ws_travel_guard = false
end

local function travel_step()
    local nxt = table.remove(travel.steps, 1)
    if not nxt then
        travel_stop()
        return
    end
    local isLast = (#travel.steps == 0)
    local here   = spaces.local_of(hl.get_active_workspace())
    local up     = (here == nil) or (nxt.id > here)
    local dur    = set_ws_style(nxt.vertical, up, travel.linear and not isLast)
    hl.dispatch(hl.dsp.focus({ workspace = tostring(spaces.to_global(nxt.id)) }))
    ws_style_revert_after(dur + 20)
    if isLast then
        travel_stop()
        return
    end
    travel.timer = hl.timer(function()
        travel.timer = nil
        travel_step()
    end, { timeout = math.max(80, math.floor(dur * 0.5)), type = "oneshot" })
end

local function ws_travel(i)
    local here = spaces.local_of(hl.get_active_workspace())

    if here and i >= 1 and i <= 9 and here == i and last_ws_id and last_ws_id ~= i then
        i = last_ws_id
    end

    if not here or i > 9 or i < 1 then
        travel_stop()
        local same = here ~= nil and here == i
        hl.dispatch(hl.dsp.focus({ workspace = same and "previous" or tostring(spaces.to_global(i)) }))
        return
    end
    if here == i then
        travel_stop()
        return
    end

    local was_traveling = (travel.timer ~= nil) or (#travel.steps > 0)
    local keep_origin   = travel.origin
    travel_stop()
    local ci     = ws_grid_index(here)
    local ti     = ws_grid_index(i)
    local c, r   = ci % 3, math.floor(ci / 3)
    local tc, tr = ti % 3, math.floor(ti / 3)

    if tc ~= c and tr ~= r then
        travel_stop()
        expo_focus(i)
        return
    end

    local steps  = {}
    while c ~= tc do
        c = c + (tc > c and 1 or -1)
        steps[#steps + 1] = { id = ws_id_for_index(r * 3 + c), vertical = false }
    end
    while r ~= tr do
        r = r + (tr > r and 1 or -1)
        steps[#steps + 1] = { id = ws_id_for_index(r * 3 + c), vertical = true }
    end
    if #steps == 0 then return end

    travel.steps  = steps
    travel.linear = #steps > 1
    travel.origin = (was_traveling and keep_origin) or here
    ws_travel_guard = true
    travel_step()
end

for i = 1, 10 do
    if i < 10 then
        hl.bind(main_mod .. " + " .. ws_keys[i], function()
            -- Espacio 5: al entrar, re-anclar el centro de la visión. El sesgo se
            -- acumula con las horas y el puntero queda corrido; esto lo resetea a
            -- la postura actual sin tocar la cámara (SIGUSR2 al motor).
            if i == 5 then
                hl.dispatch(hl.dsp.exec_cmd("~/.local/bin/vision-ctl recenter"))
            end
            expo_focus(i)
        end)
    end
    hl.bind(main_mod .. " + SHIFT + " .. ws_keys[i], function()
        -- El 10 (leia/cartridges) es un espacio extra fuera de los dos sets; se
        -- mueve al 10 de siempre. Los 9 se mueven al espacio de la pantalla con foco.
        local target = (i < 10) and spaces.to_global(i) or 10
        hl.dispatch(hl.dsp.window.move({ workspace = tostring(target) }))
    end)
end

local grid_dir = {
    up    = function(c) if c <= 6 then return c + 3 end end,
    down  = function(c) if c >= 4 then return c - 3 end end,
    left  = function(c) if (c - 1) % 3 > 0 then return c - 1 end end,
    right = function(c) if (c - 1) % 3 < 2 then return c + 1 end end,
}
local function grid_travel(dir)
    local here = spaces.local_of(hl.get_active_workspace())
    if not here then return end
    local target = grid_dir[dir] and grid_dir[dir](here)
    if target then
        fly_abort()
        travel_stop()
        if dir == "up" then
            set_ws_style(true, true, false)
        elseif dir == "down" then
            set_ws_style(true, false, false)
        else
            set_ws_style(false, false, false)
        end
        hl.dispatch(hl.dsp.exec_cmd("~/.local/bin/grid-move " .. target))
        ws_style_revert_after(800)
    end
end
hl.bind(main_mod .. " + ALT + left",  function() grid_travel("left")  end)
hl.bind(main_mod .. " + ALT + right", function() grid_travel("right") end)
hl.bind(main_mod .. " + ALT + up",    function() grid_travel("up")    end)
hl.bind(main_mod .. " + ALT + down",  function() grid_travel("down")  end)

local HOT_SIZE = 3
local HOT_REARM = 60
local HOT_POLL_MS = 120
local hot_armed = true

-- Captura en curso (~/.local/bin/shot): el script deja su PID en
-- $XDG_RUNTIME_DIR/shot/active mientras tiene una selección/editor abiertos.
-- Si el PID ya no existe (script matado con SIGKILL) el flag es viejo y se
-- ignora, así el hot corner no queda desactivado para siempre.
local SHOT_ACTIVE = (os.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/shot/active"

local function shot_in_progress()
    local f = io.open(SHOT_ACTIVE, "r")
    if not f then return false end
    local pid = f:read("*l")
    f:close()
    if not pid or not pid:match("^%d+$") then return false end
    local probe = io.open("/proc/" .. pid .. "/cmdline", "r")
    if not probe then return false end
    local cmdline = probe:read(4096) or ""
    probe:close()
    return cmdline:find("shot", 1, true) ~= nil
end

local function hot_open()
    hot_armed = false
    reset_ws_style()
    expo_fly.deliberate = true
    plugin.expo("on")
    expo_fly.open = true
    local cur = spaces.local_of(hl.get_active_workspace())
    expo_fly.sel = cur and ws_grid_index(cur) or nil
    expo_fly.want = nil
end

-- Esquina inferior izquierda del monitor bajo el puntero, en coordenadas
-- lógicas (el ancho/alto del monitor vienen en píxeles físicos).
local function in_bottom_left(p)
    local ok, m = pcall(hl.get_active_monitor)
    if not ok or not m or not m.height then return false end
    local scale = (m.scale and m.scale > 0) and m.scale or 1
    local x0, y0 = m.x or 0, m.y or 0
    local h = math.floor(m.height / scale)
    return p.x <= x0 + HOT_SIZE and p.y >= y0 + h - 1 - HOT_SIZE
end

-- Esquinas activas: las SUPERIORES de cada monitor que dan hacia afuera (sin
-- otro monitor pegado de ese lado). Con el ASUS a la izquierda de la laptop, la
-- esquina superior izquierda de la laptop cruzaba el puntero al ASUS en vez de
-- abrir la grilla (sobre todo con el mouse por mirada). Así vale para cualquier
-- disposición: ASUS → arriba a la izquierda y a la derecha; laptop → arriba a
-- la derecha.
local function monitor_rect(m)
    local scale = (m.scale and m.scale > 0) and m.scale or 1
    local w, h = (m.width or 0) / scale, (m.height or 0) / scale
    if m.transform and m.transform % 2 == 1 then w, h = h, w end
    return m.x or 0, m.y or 0, math.floor(w + 0.5), math.floor(h + 0.5)
end

local function hay_monitor_en(x, y, salvo)
    local ok, ms = pcall(hl.get_monitors)
    if not ok or not ms then return false end
    for _, m in ipairs(ms) do
        if m.name ~= salvo and not m.disabled then
            local x0, y0, w, h = monitor_rect(m)
            if x >= x0 and x < x0 + w and y >= y0 and y < y0 + h then return true end
        end
    end
    return false
end

-- ¿El puntero está en una esquina superior "de afuera" del monitor activo?
local function in_outer_top_corner(p)
    local ok, m = pcall(hl.get_active_monitor)
    if not ok or not m or not m.width then return false end
    local x0, y0, w = monitor_rect(m)
    if p.y < y0 or p.y > y0 + HOT_SIZE then return false end
    if p.x <= x0 + HOT_SIZE and p.x >= x0 then
        return not hay_monitor_en(x0 - 1, y0 + 1, m.name)
    end
    if p.x >= x0 + w - 1 - HOT_SIZE and p.x <= x0 + w then
        return not hay_monitor_en(x0 + w, y0 + 1, m.name)
    end
    return false
end

local function far_from_top_corners(p)
    local ok, m = pcall(hl.get_active_monitor)
    if not ok or not m or not m.width then return true end
    local x0, y0, w = monitor_rect(m)
    local lejos_izq = p.x > x0 + HOT_REARM
    local lejos_der = p.x < x0 + w - HOT_REARM
    return p.y > y0 + HOT_REARM or (lejos_izq and lejos_der)
end

if plugin ~= nil then
    hl.timer(function()
        local ok, p = pcall(hl.get_cursor_pos)
        if not ok or not p or not p.x or not p.y then return end
        if modes.streaming then
            -- Streameando, la esquina superior izquierda es del sistema
            -- remoto (ahí viven sus menús). La salida de vuelta a esta
            -- máquina es la inferior izquierda: abre la grilla de acá y, al
            -- elegir un workspace, Moonlight pierde el foco y suelta el
            -- teclado. Necesita Moonlight en modo mouse absoluto: con el
            -- puntero bloqueado el cursor de Hyprland no se mueve.
            if in_bottom_left(p) then
                if hot_armed and not expo_fly.open and expo_fly.busy == 0 then
                    hot_open()
                end
            elseif p.x > HOT_REARM then
                hot_armed = true
            end
            return
        end
        if in_outer_top_corner(p) then
            if shot_in_progress() then
                -- Capturando: ni abrir la grilla ni dejar armado el gesto, para
                -- que al salir de la captura con el puntero en la esquina no
                -- salte el overview.
                hot_armed = false
            elseif hot_armed and not expo_fly.open and not expo_hold.open and expo_fly.busy == 0
                and not lan_mouse_forwarding() then
                -- Reenviando por lan-mouse el cursor local se mueve igual (sin pointer
                -- lock), asi que la esquina no es del usuario: no abrir la grilla aca.
                hot_open()
            end
        elseif far_from_top_corners(p) then
            hot_armed = true
        end
    end, { timeout = HOT_POLL_MS, type = "repeat" })
end

return true
