local variables = require("base.variables")
local helpers = require("windowhelpers")

local main_mod = variables.main_mod

hl.bind(main_mod .. " + RETURN", hl.dsp.exec_cmd(variables.terminal))
-- Súper+Mayús+Enter: sesión SSH a la OTRA máquina del par laptop <-> desktop.
-- El destino lo elige ~/.local/bin/ssh-peer leyendo ~/.config/machine-type, así
-- que el atajo es el mismo en las dos máquinas.
local peer = variables.machine == "desktop" and "laptop" or "desktop"
hl.bind(main_mod .. " + SHIFT + RETURN", hl.dsp.exec_cmd(variables.terminal .. " --class ssh-peer --title \"SSH: " .. peer .. "\" ~/.local/bin/ssh-peer"))
hl.bind(main_mod .. " + SPACE",  hl.dsp.exec_cmd("omarchy-menu toggle"))
hl.bind(main_mod .. " + SHIFT + I", hl.dsp.exec_cmd("omarchy-launch-or-focus-tui \"~/.local/bin/investigaciones\""), { description = "Investigaciones (Logseq)" })
hl.bind(main_mod .. " + A", hl.dsp.exec_cmd("~/.local/bin/antigravity-ui.sh"))
hl.bind(main_mod .. " + Z", hl.dsp.exec_cmd("firefox"))

hl.bind(main_mod .. " + Q", hl.dsp.window.close())
hl.bind(main_mod .. " + L", hl.dsp.exec_cmd("omarchy-system-lock"))
hl.bind(main_mod .. " + F", function()
    helpers.focus_under_cursor()
    hl.dispatch(hl.dsp.window.fullscreen())
end)
hl.bind(main_mod .. " + SHIFT + F", function()
    helpers.focus_under_cursor()
    local w = hl.get_active_window()
    if w and not w.floating then
        hl.dispatch(hl.dsp.window.float({ action = "set" }))
    end
    hl.dispatch(hl.dsp.window.fullscreen({ action = "set", mode = "fullscreen" }))
end)
hl.bind(main_mod .. " + D", function()
    helpers.focus_under_cursor()
    hl.dispatch(hl.dsp.window.float({ action = "toggle" }))
    helpers.clamp_float(hl.get_active_window())
end)
hl.bind(main_mod .. " + SHIFT + D", hl.dsp.exec_cmd("~/.local/bin/hypr3d-toggle.sh"))
hl.bind(main_mod .. " + P", hl.dsp.exec_cmd("beckon"))

hl.bind(main_mod .. " + SHIFT + R", hl.dsp.exec_cmd("hyprctl reload"))
hl.bind(main_mod .. " + SHIFT + X", hl.dsp.exit())

-- Caps Lock: SUPER (la tecla fisica de Caps Lock) + Esc alterna el estado.
-- El estado real lo cambia Hyprland via XKB, por eso se inyecta KEY_CAPSLOCK con
-- ydotool (ydotoold corre como servicio de usuario; su device esta excluido en
-- keyd para que no se re-mapee). Requiere input:kb_options sin "caps:none".
hl.bind(main_mod .. " + ESCAPE", hl.dsp.exec_cmd("ydotool key 58:1 58:0"), { description = "Caps Lock: alternar" })

-- Voz del sistema: repetir los últimos mensajes (voz + notificaciones).
hl.bind(main_mod .. " + ALT + V", hl.dsp.exec_cmd("~/.local/bin/voice repeat"))
hl.bind(main_mod .. " + ALT + SHIFT + V", hl.dsp.exec_cmd("~/.local/bin/voice repeat 3"))
-- Terminal nueva con pi (panel tmux + foco), desde el teclado.
hl.bind(main_mod .. " + ALT + RETURN", hl.dsp.exec_cmd("~/.local/bin/pi-new"), { description = "Terminal nueva con pi" })
-- Buzón de voz: escuchar los mensajes pendientes (SUPER+ALT+B).
hl.bind(main_mod .. " + ALT + B", hl.dsp.exec_cmd("~/.local/bin/voice play-inbox"))

-- Volumen y brillo usan el OSD del shell (notch negro arriba al centro), no
-- swayosd. Los scripts de omarchy son los que hablan con wpctl/brightnessctl y
-- después disparan el OSD con el ícono correcto.
hl.bind("XF86AudioRaiseVolume", hl.dsp.exec_cmd("omarchy audio output volume +3"), { repeating = true })
hl.bind("XF86AudioLowerVolume", hl.dsp.exec_cmd("omarchy audio output volume -3"), { repeating = true })
hl.bind("XF86AudioMute",        hl.dsp.exec_cmd("omarchy audio output volume mute-toggle"))

-- Micrófono del Bluetooth + audio por los auriculares de cable.
-- Alterna entre esa combinación y el estado anterior (todo por Bluetooth).
hl.bind(main_mod .. " + ALT + M", hl.dsp.exec_cmd("~/.local/bin/audio-bt-mic toggle"), { description = "Audio: mic Bluetooth + salida por cable" })

hl.bind("XF86AudioPlay", hl.dsp.exec_cmd("playerctl play-pause"), { locked = true })
hl.bind("XF86AudioPause", hl.dsp.exec_cmd("playerctl pause"), { locked = true })
hl.bind("XF86AudioNext", hl.dsp.exec_cmd("playerctl next"), { locked = true })
hl.bind("XF86AudioPrev", hl.dsp.exec_cmd("playerctl previous"), { locked = true })

hl.bind("XF86MonBrightnessUp",   hl.dsp.exec_cmd("omarchy brightness display +3%"), { repeating = true })
hl.bind("XF86MonBrightnessDown", hl.dsp.exec_cmd("omarchy brightness display 3%-"), { repeating = true })

-- PrintScreen entra directo a capturar y Shift+Print a grabar: arrastrar toma
-- la zona, un clic la ventana. La barra cambia de modo y ofrece ventana activa
-- o pantalla completa.
-- Con la grilla abierta el atajo lo toma navigation.lua en el evento de teclado
-- (submap captura-grilla + grid-shot): el bind de Print no llega a correr ahí.
hl.bind("Print",           hl.dsp.exec_cmd("~/.local/bin/capture-menu image"), { description = "Capturar: zona, ventana o pantalla" })
hl.bind("SHIFT + Print",   hl.dsp.exec_cmd("~/.local/bin/capture-menu record"), { description = "Grabar: zona, ventana o pantalla" })
hl.bind("CTRL + Print",    hl.dsp.exec_cmd("~/.local/bin/shot -s"))
hl.bind("CTRL + SHIFT + Print", hl.dsp.exec_cmd("~/.local/bin/shot -s full"))
hl.bind(main_mod .. " + Print",       hl.dsp.exec_cmd("~/.local/bin/shot active"))
hl.bind(main_mod .. " + SHIFT + Print", hl.dsp.exec_cmd("~/.local/bin/shot -e"))

-- Botones laterales del mouse: copiar/pegar. El script decide el atajo según
-- la ventana enfocada (Ctrl+Shift+C/V en terminales, Ctrl+C/V en el resto).
hl.bind("mouse:275", hl.dsp.exec_cmd("~/.local/bin/clip-key copy"), { description = "Copiar (Shift en terminal)" })
hl.bind("mouse:276", hl.dsp.exec_cmd("~/.local/bin/clip-key paste"), { description = "Pegar (Shift en terminal)" })
hl.bind("mouse:274", hl.dsp.exec_cmd("~/.local/bin/middle-click.sh down"))
hl.bind("mouse:274", hl.dsp.exec_cmd("~/.local/bin/middle-click.sh up"), { release = true })

-- Dictado del escritorio (`dictado`): graba, transcribe con el servidor local
-- (dictado.service) y escribe en la ventana enfocada. El gesto alterna: el
-- primero abre la grabación y el segundo la cierra y pega. SUPER+I es el atajo
-- principal; F7 queda como alias cómodo.
hl.bind("F7", hl.dsp.exec_cmd("~/.local/bin/dictado"))

hl.bind("F5", hl.dsp.exec_cmd("~/.local/bin/notify-push-toggle.sh"))

hl.bind(main_mod .. " + I", hl.dsp.exec_cmd("~/.local/bin/dictado"))
hl.bind(main_mod .. " + CTRL + I", hl.dsp.exec_cmd("omarchy-launch-or-focus-tui \"~/.local/bin/dictado-historial\""), { description = "Historial de dictado" })

-- Ajustes del escritorio (omatings): ventana nativa del shell con las páginas
-- del sistema y la página Voz, que reproduce los audios que escuchó Whisper.
hl.bind(main_mod .. " + COMMA", hl.dsp.exec_cmd("omarchy-shell shell toggle omatings '{}'"), { description = "Ajustes del escritorio" })

-- Submap "dictado": lo activa `dictado` mientras graba y lo quita al
-- terminar. Ahí la tecla Enter no llega a la app: cierra el dictado, espera a
-- que se pegue todo y recién entonces presiona Enter. Se define en
-- dictado-submap.lua (al final de la carga) porque además replaysa todos los
-- binds globales: un submap reemplaza el mapa de atajos, así que si sólo
-- definiéramos Enter se apagarían los workspaces, fullscreen, etc. mientras
-- transcribís.

hl.bind("F8",  hl.dsp.exec_cmd("kitty --directory ~/dotfiles tmux new-session -A -s opencode opencode --agent dotfiles"))
hl.bind("F9",  hl.dsp.exec_cmd("~/.local/bin/tv-toggle.sh"))

-- Grabar pantalla completa (con audio del escritorio) en un solo atajo: la
-- primera pulsada arranca y la segunda detiene. El aviso al arrancar y el
-- guardado los maneja ~/.local/bin/screenrecord-toggle (ver ese script).
-- Teclas: F10 (sólo desktop), Súper+Mayús+K y la barra de PrintScreen
-- (capture-menu, donde la primera fila pasa a "Detener" al estar grabando).
-- K queda libre en Dvorak: g,c,r,h,t,n,m,w,v (y s) son las de workspaces
-- (workspace_keys en base/variables.lua).
hl.bind(main_mod .. " + SHIFT + K", hl.dsp.exec_cmd("~/.local/bin/screenrecord-toggle"), { description = "Grabar pantalla completa (toggle)" })

if variables.machine == "laptop" then
    hl.bind("F10", hl.dsp.exec_cmd("~/.local/bin/toggle-lid.sh"))
else
    hl.bind("F10", hl.dsp.exec_cmd("~/.local/bin/screenrecord-toggle"), { description = "Grabar escritorio (toggle)" })
end

hl.bind(main_mod .. " + B", hl.dsp.exec_cmd("omarchy-hyprland-window-pop"))
hl.bind(main_mod .. " + O", hl.dsp.focus({ direction = "l" }))
hl.bind(main_mod .. " + U", hl.dsp.focus({ direction = "r" }))
hl.bind(main_mod .. " + ntilde", hl.dsp.focus({ direction = "u" }))
hl.bind(main_mod .. " + E", hl.dsp.focus({ direction = "d" }))

hl.bind(main_mod .. " + TAB", function() helpers.cycle_media(true) end)
hl.bind(main_mod .. " + SHIFT + TAB", function() helpers.cycle_media(false) end)

local function move_window(dir, dx, dy)
    local w = hl.get_active_window()
    if w ~= nil and w.floating then
        hl.dispatch(hl.dsp.window.move({ x = dx, y = dy, relative = true }))
    else
        hl.dispatch(hl.dsp.window.move({ direction = dir }))
    end
end
hl.bind(main_mod .. " + SHIFT + O",      function() move_window("left",  -50, 0) end, { repeating = true })
hl.bind(main_mod .. " + SHIFT + U",      function() move_window("right",  50, 0) end, { repeating = true })
hl.bind(main_mod .. " + SHIFT + ntilde", function() move_window("up",     0, -50) end, { repeating = true })
hl.bind(main_mod .. " + SHIFT + E",      function() move_window("down",   0, 50) end, { repeating = true })

hl.bind(main_mod .. " + left",  hl.dsp.window.resize({ x = -20, y = 0, relative = true }), { repeating = true })
hl.bind(main_mod .. " + right", hl.dsp.window.resize({ x = 20, y = 0, relative = true }), { repeating = true })
hl.bind(main_mod .. " + up",    hl.dsp.window.resize({ x = 0, y = -20, relative = true }), { repeating = true })
hl.bind(main_mod .. " + down",  hl.dsp.window.resize({ x = 0, y = 20, relative = true }), { repeating = true })

-- Ahorro extremo de batería (docs/energia-laptop-82y5.md §8)
hl.bind(main_mod .. " + SHIFT + B", hl.dsp.exec_cmd("~/.local/bin/power-extreme.sh toggle"), { description = "Ahorro extremo (batería)" })

-- Barra de Omarchy: cicla el borde (top -> right -> bottom -> left). También se
-- puede arrastrar la barra o usar `omarchy bar position <borde>`.
hl.bind(main_mod .. " + ALT + SHIFT + P", hl.dsp.exec_cmd("~/.local/bin/bar-position"), { description = "Barra: cambiar de posición" })

-- Pantalla: gira entre horizontal y vertical, con la cortina de eztvn.fade en
-- medio para que el reacomodo de ventanas no se vea de golpe. Si el giro sale
-- espejado al revés, SUPER+ALT+SHIFT+O alterna las dos verticales (1 <-> 3).
hl.bind(main_mod .. " + ALT + O", hl.dsp.exec_cmd("~/.local/bin/pantalla-orientacion toggle"), { description = "Pantalla: horizontal/vertical" })
hl.bind(main_mod .. " + ALT + SHIFT + O", hl.dsp.exec_cmd("~/.local/bin/pantalla-orientacion flip"), { description = "Pantalla: invertir el vertical" })

-- Portapapeles compartido con el otro equipo (`clipboard-sync`): el demonio ya
-- empuja solo cada copia (texto, capturas, videos de screenrecord). Estos dos
-- atajos son para forzar: repetir un envío que ya se hizo o traer lo que el
-- otro equipo tenga copiado ahora mismo. J de jalar, Z de zumbar.
hl.bind(main_mod .. " + SHIFT + Z", hl.dsp.exec_cmd("~/.local/bin/clipboard-sync push --force"), { description = "Portapapeles: enviar al otro equipo" })
hl.bind(main_mod .. " + SHIFT + J", hl.dsp.exec_cmd("~/.local/bin/clipboard-sync pull"), { description = "Portapapeles: traer del otro equipo" })

hl.bind(main_mod .. " + SHIFT + P", hl.dsp.exec_cmd("~/.local/bin/ohm"), { description = "Ohm" })
hl.bind(main_mod .. " + SHIFT + Y", hl.dsp.exec_cmd("~/.local/bin/ohm https://youtube.com/"), { description = "Ohm: YouTube" })

-- Agent Seat (PR #15087): mismo switch que el botón de la barra. Si estás en el
-- asiento, vuelve a tu ventana; si no, salta al asiento y, si está vacío, abre
-- chromium ahí (el navegador por defecto de esta máquina está roto).
hl.bind(main_mod .. " + CTRL + ALT + X", hl.dsp.exec_cmd("agent-seat-switch"), { description = "Agent Seat: ir/volver" })

-- Opensky (agente de escritorio por voz/texto). Abre con Súper+Alt+P ("preguntar");
-- detiene con Súper+Alt+Esc. Súper+Alt+O ya es la orientación de pantalla, por
-- eso no se usan los atajos sugeridos por Opensky.
hl.bind(main_mod .. " + ALT + P", hl.dsp.exec_cmd("/home/eztvn/Applications/opensky/Opensky-0.9.9-linux-x64.AppImage --no-sandbox --ozone-platform=x11"), { description = "Opensky: abrir" })
hl.bind(main_mod .. " + ALT + ESCAPE", hl.dsp.exec_cmd("/home/eztvn/Applications/opensky/Opensky-0.9.9-linux-x64.AppImage --stop"), { description = "Opensky: detener" })

hl.window_rule({
    name = "opensky-bar",
    match = { title = "^Opensky$" },
    float = true,
    pin = true,
    move = { "monitor_w * 0.5 - window_w * 0.5", 40 },
})
hl.window_rule({
    name = "opensky-annotations",
    match = { title = "^Opensky Overlay$" },
    float = true,
    no_focus = true,
    no_initial_focus = true,
    move = { 0, 0 },
    size = { "monitor_w", "monitor_h" },
})

return true
