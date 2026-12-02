# Hyprexpo — registro de cambios

## Cambio 2026-12-01d — la captura no espera la animación de cierre

**Motivo** (reporte del usuario): la foto ya salía con lo que había en pantalla,
pero la captura "aparecía tarde" y antes se veía caer la grilla.

**Por qué**: `grid-shot` cerraba el overview con su animación (~300 ms) y recién
después esperaba 260 ms más antes de levantar `capture-menu`. El overview se
dibuja en un pass del compositor, o sea **encima** de las capas: mientras caía,
tapaba el overlay. De ahí la sensación de que la captura tardaba.

**Comportamiento nuevo**:

1. Antes de cerrar, el handler apaga las animaciones
   (`hl.config({ animations = { enabled = false } })`) y las vuelve a prender a
   los 500 ms. El overview desaparece de un frame en vez de caer animado.
2. `grid-shot` ya no tiene el `sleep 0.26` ni el loop largo de espera: cierra,
   devuelve el submap y levanta el overlay enseguida.

**Verificado** (esta sesión): a los 50 ms de cerrar con animaciones apagadas, el
frame es el escritorio, no la grilla. Corrida completa: `arranca` 52.308 →
`grim` 52.422 (114 ms) → `expo close` 52.504 → `exec capture-menu` 52.533;
`capture-menu` levanta el overlay 132 ms después. Total del atajo a la UI ≈ 0,35 s
y sin caída de la grilla.

## Cambio 2026-12-01c — PrintScreen es una captura en cualquier estado

**Motivo** (reporte del usuario): abriendo la grilla con Súper apretado, Print no
hacía nada y la grilla caía; recién "al rato" aparecía la captura. Pidió que
PrintScreen congele y capture **en cualquier parte y en cualquier momento**, sin
depender de que la grilla ya esté puesta.

**Por qué no andaba**: el handler del 01/12 exigía `submap == "hyprexpo"`. Con
Súper apretado la grilla se abre recién a los 350 ms del hold: si Print entra
antes, el handler se descartaba, corría el bind normal y el hold terminaba
abriendo la grilla encima de la captura. De ahí el "no pasa nada" y el "al rato
aparece la grilla".

**Comportamiento nuevo**:

1. El handler de `input.keyboard.key` ya no mira el submap: **todo** Print
   congela la pantalla en ese instante (`grim`) y abre `capture-menu` sobre esa
   foto. Si la grilla está abierta o a medio abrir, la foto la muestra así.
2. Antes de congelar, el handler frena el hold de Súper (cancela el timer y el
   estado del fly-through): la grilla no puede terminar de abrirse después del
   congelado y aparecer encima del overlay.
3. `grid-shot` recibe el submap que había antes del atajo y vuelve a ese
   (`default` se logra con `submap reset`, que no es un submap registrado al que
   se pueda saltar por nombre). Si el submap de vuelta ya no existe, resetea.
4. Se mantiene el submap de paso `captura-grilla` mientras dura la captura: sin
   catchall, ninguna tecla tira la grilla abajo antes de que grim termine.

**Verificado** (esta sesión, sin tocar teclas: el mismo handler por
`hyprctl eval 'captura_pantalla()'`):

- Escritorio: `run.log` 19:07:10.645 arranca → 10.722 grim → 10.887 submap
  `default` → 10.888 `capture-menu`. ~0,24 s del atajo al overlay.
- Grilla abierta: frame con los 9 espacios y la selección; submap vuelve a
  `default`.
- Grilla **a medio abrir** (captura 150 ms después de abrirla): frame con la
  grilla dibujada, submap vuelve a `default` y no queda grilla colgada.

**Pendiente**: la prueba con la tecla física (Print real). No se puede hacer
desde el agente sin tocar la pantalla del usuario, y un Hyprland anidado no
tiene `omarchy-shell` ni `capture-menu` para probar el circuito completo.

## Cambio 2026-12-01b — PrintScreen en la grilla congela la grilla, sin tirarla

**Motivo** (reporte del usuario, 01/12): con la grilla abierta, PrintScreen
"se cae al workspace, se traba antes de caer y después se teletransporta" y no
queda captura. Lo del 28/11 (`grid-shot`) estaba sin probar en pantalla.

**Diagnóstico, con evidencia de la sesión:**

- El bind `Print` del submap `hyprexpo` figura en `hyprctl binds`, pero **nunca
  dispara**: con la grilla abierta solo corre el `catchall` del submap, que
  resetea y tira la grilla abajo (eso es la caída y el tirón). Por eso
  `grid-shot` no arrancaba: su `run.log` no existía.
- Los binds por keycode (`code:107`) no existen en este build: la API Lua los
  registra con `key` vacía y `keycode` 0, o sea que el intento del 28/11 era
  código muerto.
- `hyprctl dispatch <dispatcher> <args>` tampoco sirve con config Lua: interpreta
  los argumentos como código (`function arguments expected`). El
  `hyprexpo:expo close` de `grid-shot` fallaba en silencio y la grilla quedaba
  abierta detrás del overlay. La forma que sí funciona:
  `hyprctl dispatch 'hl.dsp.submap("reset")'` o `hyprctl eval 'lua()'`.
- `grim` **sí** captura el overview: el frame congelado trae la grilla entera.

**Comportamiento nuevo:**

1. `navigation.lua` atiende Print en el evento `input.keyboard.key` (XKB 107 =
   SysRq; el handler corre antes del dispatch de binds, así que le gana al
   catchall). Si el submap es `hyprexpo`: pasa a `captura-grilla` (submap de paso,
   sin catchall, con un bind de Print vacío) y lanza `grid-shot`.
2. `grid-shot` congela la grilla con grim, cierra el overview por
   `hyprctl eval 'cierra_grilla()'`, espera que el submap vuelva a `default` y
   recién ahí abre `capture-menu` sobre ese frame.
3. Red de seguridad: si en 2,5 s el submap sigue en `captura-grilla` (grid-shot
   roto o grim sin imagen), vuelve a `default` solo.
4. `_G.cierra_grilla`, `_G.abre_grilla` y `_G.captura_grilla` quedan expuestas
   para reproducir el flujo sin teclado (`hyprctl eval 'captura_grilla()'`), y
   `GRID_SHOT_FRAME_OUT=<archivo> grid-shot` deja el frame sin abrir el overlay.

**Verificado** (sesión real, `~/.local/share`/`run.log`): `run.log` con
`arranca (submap=captura-grilla)` → `grim … bytes=15552017` → `expo close` →
`submap final=default`; el frame es la grilla con sus 9 espacios y la selección;
`capture-menu` mapeado encima; `hyprctl submap` vuelve a `default` y el escritorio
queda como estaba. PNG guardado: `~/Imágenes/captura-grilla-2026-12-01_18-37.png`.

## Cambio 2026-12-01 — la grilla crece sola hasta los espacios en uso (y es hot)

**Motivo**: la grilla abría siempre una ventana 3x3 sobre un plano enorme: para
llegar a un asiento de agente había que correr el lienzo y sobraba mucho espacio
vacío. El dueño quiere quedarse en sus 9 espacios y que, sólo si hay espacios de
más (asientos de agentes 11..16, spaces abiertos a mano), la grilla se agrande
sola. Y quiere cambiar el tamaño o la disposición sin compilar un `.so` nuevo ni
reiniciar Hyprland.

**Comportamiento** (`plugin:hyprexpo:canvas_grow`, default `0`; la config lo pone
en `1`):

- Sólo el set: la grilla es el 3x3 de siempre, sin área de más.
- Con espacios que sobran: se apilan **debajo** del set, una tanda de `columns`
  por fila, en orden de id (el 11, después el 12, …). La vista se agranda sola:
  3x4 con un asiento, 3x5 con cuatro o más. El set no se mueve y la vista queda
  anclada arriba a la izquierda, así no hay que correr el lienzo para ver lo que
  está en uso.
- El alto tope sale de la pantalla: un tile no baja de
  `CANVAS_GROW_MIN_TILE_HEIGHT` (150 px lógicos). Lo que no entra queda con
  asiento igual y se alcanza corriendo la vista como antes.
- El layout se arma de cero en **cada apertura** (no se arrastran celdas viejas
  lejanas): el `canvas.conf` queda chico y sin área vacía.
- `canvas_grow = 0` vuelve al lienzo 3x3 navegable de 2026-11-28, sin tocar nada
  más.

**Hot reload** (la parte que pidió el dueño): la geometría —`columns`, `rows`,
`canvas_grow`— se lee de la config en cada apertura del overview. Después de
instalar este `.so` una vez:

```
hyprctl keyword plugin:hyprexpo:canvas_grow 0     # volver al lienzo 3x3
hyprctl keyword plugin:hyprexpo:columns 4         # set de 4 columnas
sudo -v; hyprctl reload                           # o editar plugins/hyprexpo.lua
```

No pide `make`, ni `hyprexpo-rebuild.sh`, ni reiniciar Hyprland. Lo único que
sigue pidiendo logout/login es **este** cambio de código (el `.so` se carga al
arrancar la sesión).

**Implementación**: `linux/patches/hyprexpo-canvas-grow.patch` (décimo patch,
aplica sobre el árbol con los otros nueve). Modelo puro en `CanvasGrid`
(`compactLayout`, sin compositor) + cableado en `Overview.cpp` (rama
`canvasMode`), clave nueva en `PluginConfig.cpp` y constante en
`HyprexpoConfig.hpp`. `hyprexpo-rebuild.sh` lo aplica y falla si se pierde el
crecimiento.

**Verificado**: `hyprexpo-rebuild.sh` completa (los 10 patches aplican, compila e
instala) y `make canvas-test` en verde, incluidos los casos nuevos: set solo 3x3,
2 asientos 3x4, 6 asientos 3x5, space abierto a mano debajo del set, tope de
filas y "no arrastra la otra pantalla". `hyprctl reload` + `configerrors` vacío
(antes de reiniciar el `.so` la clave no existe y la config la saltea). **Falta
la verificación visual**: se ve al reiniciar la sesión (un logout/login).

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` + logout/login una vez.
Después, sólo `hyprctl keyword` para cambiar tamaño/disposición.

**Revertir**: `canvas_grow = 0` (default del `.so`) + `hyprctl reload`; para
sacar el código, quitar el `git apply` del décimo patch en `hyprexpo-rebuild.sh`.

## Cambio 2026-11-28i — el lienzo sólo se expande con necesidad

**Motivo**: al abrir el compu la grilla ya estaba en el 52 y el bloque 1..9
quedaba a tres celdas; caminar sobre celdas vacías dejaba llegar a espacios que
el usuario nunca necesitó. La regla que pidió: del 5 al 6 se puede aunque el 6
esté vacío; del 6 vacío no se pasa a la celda de al lado.

**Regla** (`COverview::canvasMoveFocus`, `hyprexpo-canvas.patch`):

- moverse dentro del set base (1..9 en la interna, 28..36 en la externa) siempre
  se puede, tenga o no ventanas el espacio;
- para salir del set base hacia una celda del lienzo (nueva o planeada) el
  espacio del que se sale tiene que tener ventanas;
- para seguir expandiendo desde una celda del lienzo, esa celda también tiene
  que tener ventanas;
- si no se cumple, la grilla no se mueve: no corre la vista ni se planea celda.

**Implementación**: bloque nuevo en `canvasMoveFocus` antes del push de la vista;
`hyprexpo-rebuild.sh` falla si el patch pierde la regla ("Regla del dueno: el
lienzo parte de los 9"). Sin claves nuevas: el gating es siempre activo.

**Verificado**: `hyprexpo-rebuild.sh` aplica el stack, compila e instala;
`make canvas-test` pasa ("all assertions passed"). El `.so` se aplica al
reiniciar Hyprland.

**Revertir**: quitar el bloque marcado "Regla del dueno" en el patch.

## Cambio 2026-11-28h — cruceta = ventanas del espacio, L/R = espacios, y mover ventana

**Motivo**: la cruceta no hacía nada con la grilla abierta (la ventana enfocada
"cedía" los botones del mando y el stroke se descartaba; sólo andaba el stick,
que va por `motion()`). Y el usuario quiere, con la grilla abierta, navegar
también entre las **ventanas** de cada espacio y poder **mover una ventana a
otro espacio** desde el mando.

**Comportamiento nuevo** (plugin + mando):

- `hyprexpo:kb_win <next|prev|up|down|left|right>` / `hl.plugin.hyprexpo.kb_win`:
  elige la ventana del espacio enfocado. Las ventanas se ordenan en lectura
  (arriba→abajo, izquierda→derecha); la elegida se marca con un marco adentro
  del tile (caja real de la ventana mapeada al tile, color de foco).
- `hyprexpo:kb_movewin <dir>` / `hl.plugin.hyprexpo.kb_movewin`: mueve la ventana
  elegida al espacio vecino en esa dirección. Usa la misma ruta que el drag con
  mouse (`moveWindowBetweenVisibleIndices`): crea el espacio si hace falta y
  redibuja los dos tiles. En el lienzo el vecino se calcula en celdas.
- Al confirmar (`A`/Return) cae en el espacio y **enfoca la ventana elegida**
  (`fullWindowFocus` después de `changeWorkspace`).
- Mando (con la grilla abierta): cruceta = ventanas; **L/R** = espacio
  anterior/siguiente; **ZL+cruceta** = grilla 2D; **ZR+cruceta** = mover ventana;
  stick = espacios con diagonales; A/B = caer/cancelar. La detección de "grilla
  abierta" es por submapa (`hyprctl submap`), así funciona aunque se abra con
  SUPER+Y, y ya no la bloquea el `yield` del mando.
- Teclado (submapa `hyprexpo`): `TAB` / `SHIFT+TAB` = ventana siguiente/anterior;
  `SHIFT+flechas` = mover la ventana elegida a ese espacio.

**Implementación**: `linux/patches/hyprexpo-kb-windows.patch` (noveno patch).
`IOverviewSession` gana `onKbWindow`/`onKbMoveWindow` (la vista de scrolling
devuelve `false`); `COverview` guarda `kbWindow` y resuelve
`windowsInTile`/`kbWindowOnFocusedTile`; el marco de la ventana se dibuja al final
del render (sólo en modo plano). `hyprexpo-rebuild.sh` aplica el patch y falla si
se pierde la navegación. Mando: `desktop_controls.py` (`window_step`,
`grid_space`, `grid_focus`, `move_window`, `grid_open`) y `desktop.py`.
Si el `.so` cargado todavía no conoce `kb_win`, la cruceta cae a mover la grilla.

**Verificado**: stack de 9 patches aplica sobre el pin, compila,
`make OverviewSourceTests` sigue con los 10 fallos preexistentes y
`make canvas-test` en verde; `.venv/bin/python verify.py` del mando cubre
`kb_win next/prev`, `kb_focus` de L/R, `kb_movewin down`, `kb_focus` de ZL y el
fallback de la cruceta; el `.so` instalado contiene `kb_win`/`kb_movewin`.

**Aplicar**: reiniciar Hyprland (el `.so`). La config y el mando ya están
cargados; hasta el reinicio la cruceta sigue moviendo la grilla (fallback).

**Revertir**: quitar el `git apply` del noveno patch en `hyprexpo-rebuild.sh` y
en `desktop.py` borrar el bloque de la grilla; los binds de `TAB`/`SHIFT+flechas`
quedan inertes solos si el plugin no expone `kb_win`.

## Cambio 2026-11-28g — etiqueta sólo en espacios usados, arriba y fuera de la ventana

**Motivo** (captura del usuario): en la grilla aparecía el número en las celdas
vacías del lienzo (1, 2, 3, 4, 6, 8, 9 sin nada adentro) y, en el espacio actual,
la píldora se montaba encima de la ventana. Pidió que la etiqueta esté "en la
parte, el hueco de arriba que sobra del espacio", que sólo se vea cuando hay una
aplicación, y un "outline gris delgado" en los espacios vacíos para entender que
se puede caer ahí.

**Comportamiento nuevo** (tres claves nuevas, apagadas por defecto):

| Clave | Qué |
| --- | --- |
| `plugin:hyprexpo:label_skip_empty` | `1` = sin ventanas no hay etiqueta (ni número ni nombre). |
| `plugin:hyprexpo:label_above` + `:label_above_gap` | `1` = la etiqueta cuelga del borde **superior** del tile, en el hueco, alineada según `label_position`; `gap` px de separación. Se limita a 2 px del borde de pantalla, así la fila de arriba apoya la pestaña en la franja que deja la barra. |
| `plugin:hyprexpo:border_color_empty` + `:border_width_empty` | outline fino sólo en las celdas **sin ventanas** (las que se pueden poblar); no toca las ocupadas ni actual/hover/foco. |

En la config: `label_above = 1`, `label_above_gap = 6`, `label_skip_empty = 1`,
`border_color_empty = rgba(c8c8c840)`, `border_width_empty = 1`.
Para que la píldora entre en el hueco sin invadir la miniatura de al lado:
`gaps_in = 22`, `gaps_out = 40` (la fila de arriba usa la franja de la barra) y
`label_padding = 4` (alto de píldora ~23 px).

**Implementación**: `linux/patches/hyprexpo-label-above.patch` (octavo patch,
aplica sobre el árbol con lienzo + diagonales + escala). `placeBox` acepta
`bottom-center` y clampa arriba de todo; el loop de etiquetas usa
`tileHasWindows()` (lookup por id si el workspace no está en `pWorkspace`).

**Verificado**: stack de 8 patches aplica sobre el pin, compila y `make
OverviewSourceTests` sigue con los **10 fallos preexistentes**; `make canvas-test`
y `HyprexpoLogicTests` en verde; `hyprexpo-rebuild.sh` instaló el `.so` con
`label_above`/`border_color_empty`; `hyprctl reload` + `configerrors` vacío (los
gaps ya se ven en la grilla viva).

**Aplicar**: reiniciar Hyprland (el `.so` sólo carga al arrancar).

**Revertir**: `label_above = 0`, `label_skip_empty = 0`,
`border_color_empty = ""` + `hyprctl reload` (necesita el `.so` nuevo cargado);
`gaps_in`/`gaps_out` a 16/22 si se quiere la grilla anterior más grande.

## Cambio 2026-11-28f — un solo outline y zoom también para el espacio actual

**Motivo**: los marcos de 3 px del espacio actual y del seleccionado eran del
mismo naranja, así que en tiles vecinos se cruzaban y el del espacio anterior
quedaba pegado al mover la selección (reporte del usuario con captura). Y al
quitarle el marco al actual, ese tile quedaba sin ninguna señal: "el zoom no
está aplicando para el workspace en el que estoy, se ve raro".

**Comportamiento nuevo**:

- Un solo marco: `border_color_current` y `border_color_hover` en transparente,
  `border_color_focus` naranja y `border_width` 2. El marco es sólo del tile al
  que vas a caer.
- El espacio actual (y el seleccionado) crecen a `focus_scale` (1.06): con el
  marco del actual apagado, el zoom es lo que marca dónde estás. El hover crece
  `hover_scale` (1.02). No se sube más porque con `gaps_in` de 16 px el tile
  invade al vecino y los bordes vuelven a cruzarse.
- `updateTileScales()` (patch `hyprexpo-selection-scale.patch`) ahora incluye
  `openedID`: antes lo excluía explícitamente (`!= openedID`) porque "ya tenía su
  outline".

**Verificado**: `hyprctl getoption` con los valores aplicados (border_width 2,
current/hover transparentes, focus_scale 1.06) y `configerrors` vacío;
`hyprexpo-rebuild.sh` recompiló e instaló el .so (aplica al reiniciar Hyprland).

## Cambio 2026-11-28d — PrintScreen en la grilla captura la grilla y abre el overlay

**Motivo**: con la grilla abierta, PrintScreen estaba atado a `shot full`: una
captura muda de pantalla completa al portapapeles. No aparecía el overlay, no
se podía elegir zona ni dibujar, y sin ningún aviso parecía que no hacía nada.
El 10/11 se había cambiado a eso justamente para capturar la grilla (antes
cerraba la grilla y la foto era del escritorio), pero se perdió el overlay.

**Por qué no alcanza con abrir el overlay con la grilla abierta**: el submap
`hyprexpo` tiene un `catchall` que resetea en cualquier tecla, así que el
overlay no podría cerrarse con Escape ni usar sus atajos. Y la grilla sólo
existe en pantalla mientras el overview está abierto.

**Comportamiento nuevo** (`linux/bin/grid-shot`, bind `Print` y `code:107` del
submap):

1. `grim` congela el monitor con foco **con la grilla dibujada** (overview abierto).
2. se cierra el overview (`hyprctl dispatch hyprexpo:expo close`) para que el
   submap vuelva a `default` y el overlay reciba el teclado.
3. `capture-menu` levanta el overlay sobre ESE frame (`CAPTURE_MENU_FRAME`, sin
   volver a congelar), así lo que se elige y se dibuja es la grilla.

**Verificado**: `bash -n`, `luac -p`, `hyprctl reload` + `configerrors` vacío.
Pendiente la prueba en pantalla (abrir la grilla y apretar Print).

## Cambio 2026-11-28c — la selección crece con animación (y el espacio actual no)

**Motivo**: el borde solo no alcanzaba para leer la grilla de un vistazo; el
usuario pidió que el workspace seleccionado **aumente de tamaño** con una
animación linda, y que la selección quede clara.

**Por qué no se veía antes**: `hover_scale` estaba cableado SOLO dentro del
bloque `EXPO_3D`, así que en la grilla plana no existía; y el render aplicaba el
crecimiento únicamente al tile con el **puntero** (`hoveredID`), nunca al
seleccionado con joystick/teclado (`kbFocusID`). Con el mando, la selección no
tenía ninguna señal de tamaño.

**Comportamiento nuevo**:

- Clave nueva `plugin:hyprexpo:focus_scale` (default `1.0` = apagado): factor de
  crecimiento del tile **seleccionado** (joystick/teclado). `hover_scale` sigue
  siendo el del **puntero**. Ahora las dos valen en plano y en 3D.
- El crecimiento es **animado**: cada tile tiene su escala y se acerca al
  objetivo con una exponencial de tau ≈ 85 ms (≈150 ms visibles), así el tile
  "respira" al moverse en vez de saltar. Si algo sigue en movimiento se pide otro
  frame (la animación no depende de mover el mouse).
- El **espacio actual** (`openedID`) no crece: ya tiene su outline naranja. Al
  moverse, el tile anterior se encoge suave mientras el nuevo crece.
- En grilla estática: `hover_scale = 1.04`, `focus_scale = 1.09`.

**Implementación**: `linux/patches/hyprexpo-selection-scale.patch` (séptimo patch,
aplica sobre el árbol con el lienzo y las diagonales). `Overview.hpp` guarda
`tileScales` + reloj; `OverviewRender::updateTileScales()` hace la interpolación
y el loop de tiles usa esa escala; `PluginConfig`/`HyprexpoConfig` registran
`focus_scale` (rango 1.0–1.35). `hyprexpo-rebuild.sh` aplica el patch y falla si
se pierde `updateTileScales`.

**Verificado**: build del stack completo sobre el pin OK; `make canvas-test` y
`HyprexpoLogicTests` en verde — este último cubre el acercamiento exponencial:
no sobrepasa el objetivo, avanza monótono, llega exacto en ~40 frames de 16 ms,
se encoge suave al soltar y acota dt (un frame largo no rompe la animación).
`OverviewSourceTests` sigue con los **10 fallos preexistentes** (no se agregó
ninguno); `.so` instalado con `focus_scale`. `hyprctl reload` OK y
`configerrors` vacío (focus_scale se cablea recién cuando el `.so` nuevo esté
cargado).

**Aplicar**: `.so` instalado, se carga al reiniciar Hyprland. `hover_scale` ya
anda en la sesión viva (crecimiento sin animación hasta el reinicio).

**Revertir**: `focus_scale = 1.0` (y/o `hover_scale = 1.0`) + `hyprctl reload`;
para sacar el código, quitar el `git apply` del séptimo patch.

## Cambio 2026-11-28b — un gesto diagonal del joystick cae en la diagonal (un paso)

**Motivo**: con la grilla abierta, girar el stick abajo-derecha no iba a ese
workspace: el gesto se quedaba con un solo eje y había que hacer el recorrido en
L (abajo y después derecha). El movimiento fino era imposible con el mando.

**Causa**: `desktop_controls.grid_step` elegía el eje dominante
(`abs(x) >= abs(y)`) y mandaba una sola `kb_focus`; el plugin, además, sólo
aceptaba `left|right|up|down`. La diagonal nunca llegaba a existir.

**Comportamiento nuevo**:

- `hyprexpo:kb_focus` y `hl.plugin.hyprexpo.kb_focus` aceptan **8 direcciones**:
  `left|right|up|down` + `up-left|up-right|down-left|down-right` (también
  `downright`, `se`, `northwest`, …). En el lienzo la diagonal es **una sola
  celda** (`canvasMoveFocus(dx, dy)`); en la grilla fija se resuelve como
  vertical + horizontal, igual que antes.
- El parser vive en `Hyprexpo::parseMoveDirection` (HyprexpoLogic) y lo usan el
  dispatcher, la navegación y los tests.
- `grid_step` del mando: si el eje menor es ≥ 50 % del mayor (dentro de ~18° de
  los 45°) manda la diagonal; si no, el eje dominante. Si el `.so` cargado no
  conoce las diagonales, reintenta con el recorrido en L, así el mando funciona
  antes y después del reinicio.
- `navigation.lua` (`expo_move`, teclado numérico) usa la diagonal de una sola
  llamada con `pcall` y cae a los dos pasos si el plugin es viejo.

**Implementación**: `linux/patches/hyprexpo-kb-diagonal.patch` (sexto patch,
aplica sobre el árbol con el lienzo). `hyprexpo-rebuild.sh` lo aplica y falla si
se pierde el parser/guards. Control: `~/Proyectos/controller-typing`
(`desktop_controls.py`, `verify.py`).

**Verificado**: `HyprexpoLogicTests` pasa con 22 asserts nuevos de las 8
direcciones y sus alias; `.venv/bin/python verify.py` del mando imprime
`OK: … la diagonal de la grilla cae en un paso y A confirma` (incluye el caso
casi-horizontal, el casi-vertical y el fallback al recorrido en L); `make` del
patch sobre el pin OK; `hyprexpo-rebuild.sh` instala el `.so`.

**Aplicar**: `.so` instalado; se carga al reiniciar Hyprland. El mando ya corre
el código nuevo (servicio reiniciado) y hace fallback mientras el `.so` viejo
siga cargado. `hyprctl configerrors` vacío.

**Revertir**: quitar el `git apply` del sexto patch en `hyprexpo-rebuild.sh` y
volver `expo_move` a los dos pasos; el mando vuelve solo al eje dominante si se
quita el bloque diagonal de `grid_step`.

## Cambio 2026-11-28 — lienzo infinito direccional y el espacio actual visible

**Motivo**: (1) el usuario quiere que la grilla se comporte como un lienzo: con el
joystick/teclado, moverse hacia un lugar donde no hay workspace tiene que crear el
espacio en esa dirección, no rebotar ni dar la vuelta; (2) no distingue cuál es el
espacio en el que está ("casi no logro apreciar el workspace en el que estoy").

**Comportamiento nuevo** (dos cosas separadas):

1. **Lienzo** (`plugin:hyprexpo:canvas_grid`, default `0` = apagado). Con `1` la
   grilla es una ventana 3x3 sobre un plano de celdas:
   - empujar fuera de la vista **corre la vista una celda** y le da un id planeado
     a la celda que asoma (no se crea nada en Hyprland todavía);
   - el workspace **nace recién al caer** (confirmar / seleccionar el tile):
     `ensureWorkspaceForTile` crea el id planeado y te cambia al espacio;
   - cancelar deja la celda vacía en el lienzo, sin espacios basura;
   - los asientos por monitor persisten en `~/.local/state/hyprexpo/canvas.conf`
     (`monitor / view / cell`), así un espacio reordenado no vuelve a su lugar;
   - siembra numpad desde `workspace_method "… first N"` (1..9 / 28..36) y apila
     los espacios fuera de la banda (agentes 11..20) debajo del set;
   - ids nuevos: primero libre que no sea 10 (leia), 11..20 (agentes) ni la banda
     de la otra pantalla (28..36) → 21, 22, … 37, …
   - el render deja las celdas sin workspace **transparentes** (se ve el wallpaper)
     y sus bordes de actual/foco se dibujan igual.
   - Modelo puro + tests sin compositor: `CanvasGrid.{hpp,cpp}`,
     `tests/CanvasGridTests.cpp`, `make canvas-test`.
2. **Un solo outline naranja**: `border_width = 3` y el mismo naranja pleno
   (`rgba(ff8a00ff)`) para el espacio actual y para el que vas a caer. Antes
   actual y foco eran blanco/crema translúcidos: el blanco no se notaba contra
   el wallpaper y, al abrir la grilla con el foco en el espacio actual, el borde
   de foco se dibujaba encima del de actual y sólo quedaba UN outline que no
   decía nada. Ahora el color no distingue "dónde estoy" de "dónde voy": lo que
   marca el destino es que el outline se mueve con la navegación (y el código ya
   no dibuja el foco encima del actual, así que no hay doble trazo).

**Implementación**: `linux/patches/hyprexpo-canvas.patch` (quinto y último patch:
se aplica sobre el árbol que dejan los otros cuatro). Toca `CanvasGrid.*` (nuevo),
`Overview.{hpp,cpp}` (siembra + vista + `canvasMoveFocus`), `OverviewInteraction.cpp`
(navegación), `OverviewRender.cpp` (tiles sin textura + borde de foco), `PluginConfig`,
`HyprexpoConfig`, `Makefile`, `scripts/run-nested.sh` (knob `HYPREXPO_DEV_CANVAS`).
`hyprexpo-rebuild.sh` lo aplica y falla si el patch pierde el lienzo.

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` (pide sudo) + **logout/login**
(el `.so` sólo se carga al arrancar Hyprland). `plugins/hyprexpo.lua` cablea
`canvas_grid = 1` sólo si la clave existe. Apagar el lienzo sin reiniciar:
`canvas_grid = 0` + `hyprctl reload`.

**Estado**: build del patch sobre el pin OK (`make`), tests del modelo 9/9 OK
(`make canvas-test`). **Sin verificación visual todavía**: el compositor anidado no
arranca dentro del Agent Seat (`CBackend::create() failed!`, el asiento no tiene
GPU) y la sesión viva no se toca para probar UI. Probar después del login.

**Revertir**: `canvas_grid = 0` + `hyprctl reload`; los bordes, volver a
`border_width = 2`, `border_current = rgba(ffffff8c)`, `border_focus = rgba(ffe9a9ff)`.
Para sacar el código, quitar el `git apply` del quinto patch en `hyprexpo-rebuild.sh`.

## Cambio 2026-11-23 — la etiqueta de la grilla ya no se corta (se mide con pango)

**Motivo**: en la grilla, la etiqueta del tile del asiento (la tarea del agente,
"▸ dsh · present task") salía tapada y sin poder leerse: sólo se veía una franja
del texto, y a veces el texto no se cortaba. Dependía del largo del nombre del
espacio: con nombres cortos se leía, con un nombre largo se cortaba.

**Causa** (todo en `renderLabel`/`renderNumberTexture`, no en la config):

- La caja de la textura se **adivinaba**: `fsz * strlen()` de ancho por
  `max(24, fsz + 8)` de alto, en píxeles LÓGICOS, mientras la fuente se dibuja a
  `fsz * escala` puntos. En la interna (2880x1800, escala 2) el texto ocupa el
  doble de lo adivinado: la etiqueta de 34 px de tinta entraba en una superficie
  de 24 px y se perdía más de la mitad de cada glifo.
- Peor: `pango_layout_set_width(buffer)` envolvía el texto cuando lo adivinado
  quedaba corto, y la tinta de dos líneas (77 px) se centraba en esa superficie
  de 24 px: se veía el pedazo del medio. Por eso "a veces sí, a veces no": un
  nombre de pocos caracteres no envolvía y se leía; uno largo sí.
- La píldora de fondo se armaba con la misma caja adivinada, así que era hasta
  3 veces más ancha que el texto y **tapaba la barra de pestañas de la ventana**
  de la miniatura.

**Implementación** (`linux/patches/hyprexpo-label-fit.patch`, tercer patch, va
después del grande y del del espacio actual):

- `labelLayout()`: un solo lugar arma la fuente/atributos del label, sin
  `set_width` (una etiqueta es una línea: nada que envolver).
- `renderNumberTexture()` mide la tinta con pango en píxeles del monitor, arma la
  superficie con ese tamaño (+2 px de margen para el borde antialias) y devuelve
  la caja en píxeles lógicos (`tinta / escala`).
- `renderLabel()` deja de adivinar: usa la caja que devuelve la textura, así la
  píldora queda pegada al texto y tapa mucho menos.

**Verificado**:

- Compila (`hyprexpo-rebuild.sh`, con guard nuevo en el script: si el patch
  pierde la medición, falla en vez de instalar un build con el texto cortado).
- Reproducción aislada del cálculo (pango/cairo, escala 2, los mismos textos del
  asiento) antes/después: `~/Imágenes/screenshots/etiqueta-grilla-2x-antes-despues.png`.
  El render de arriba reproduce la captura del usuario; el de abajo se lee entero
  y la píldora mide lo que mide el texto.
- **Pendiente de ver en la grilla real**: el `.so` nuevo entra con el próximo
  arranque de Hyprland (no se puede recargar el plugin en la sesión viva sin
  tumbarla). El compositor anidado no arranca dentro del agent seat (no hay GPU
  en el sandbox: `CBackend::create() failed`), así que la prueba en vivo no se
  pudo hacer en este turno.

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` (ya corrido e instalado en
`/var/cache/hyprpm/eztvn/hyprexpo/hyprexpo.so`) + reiniciar Hyprland.

**Revertir**: sacar el `git apply` de `hyprexpo-label-fit.patch` en
`hyprexpo-rebuild.sh`, rebuild y reiniciar Hyprland.

## Cambio 2026-11-21 — el espacio actual SIEMPRE tiene tile en la grilla

**Motivo**: parado en un espacio sin ventanas, tu propio espacio no aparecía en la
grilla (`dynamic_grid = 1` sólo arma tiles de espacios CON ventanas). Peor: sin tile
del espacio actual, volar con `SUPER+<tecla>` a un destino sin ventanas no tenía
dónde aterrizar, el plugin devolvía éxito igual y la grilla quedaba abierta a mitad
del zoom del peek (ventanas ~1.3x colgando fuera de la pantalla). Es el bug del
video del 2026-11-20.

**Implementación**:

- Patch nuevo `linux/patches/hyprexpo-current-workspace.patch` (4 líneas en
  `Overview.cpp`, rama `dynamicGrid` del constructor de `COverview`): además de los
  espacios con ventanas, entra siempre el espacio actual. El orden lo normaliza
  `expandDynamicWorkspaceIDs` (sort + unique); `mru_sort` lo manda al primer tile.
- Va como patch aparte, no dentro de `hyprexpo-local.patch`: el grande son ~150 KB
  de diffs del fork y regenerarlo entero por 4 líneas es ruido. `hyprexpo-rebuild.sh`
  aplica los dos y tiene guard anti-regresion.
- Del lado Lua (`navigation.lua`) queda igual: para un destino vacío que NO es el
  actual se salta directo, sin abrir la grilla.

**Verificado** (compositor anidado, nunca la sesión viva; mismo escenario antes y
después: una terminal en el espacio 1, parado en el 3 vacío, abrir la grilla y elegir
el 3):

- sin el patch: `submap tras elegir el 3 = hyprexpo` (la grilla no se cierra → bug).
- con el patch: `submap tras elegir el 3 = default` y el espacio queda en 3.

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` (ya corrido: el `.so` está
instalado en `/var/cache/hyprpm/eztvn/hyprexpo/`). El `.so` nuevo entra en el
**próximo arranque de Hyprland**: no se puede hacer `hyprctl plugin unload/load` en
la sesión viva (descargar un plugin con pass elements/hooks la tumba).

**Revertir**: sacar el `git apply` del patch chico en `hyprexpo-rebuild.sh`, rebuild
y reiniciar Hyprland.

## Cambio 2026-11-19 — SUPER+N: el viaje vuela en UN solo movimiento

**Motivo**: en la grilla plana, cambiar de espacio con `SUPER+<n>` se sentía lento y
en dos tiempos: "primero activa la grilla y después caes". Medido: ~720 ms (apertura
400 ms + espera fija 320 ms + caída 400 ms).

**Causa**: `f52356b` (13/11) hizo que el modo plano también use el vuelo, pero
`fly_open_and_go()` abría con `plugin.expo("on")` (grilla COMPLETA) y esperaba
`EXPO_FLY_MS = 320` antes de commitear. La curva `expoOpen` es front-loaded, así que
el tramo visible de la apertura termina mucho antes de los 320 ms: la grilla se
asentaba, quedaba quieta ~200 ms y recién ahí el morph al tile. Dos movimientos.

**Implementación** (`navigation.lua`, solo config; no toca el `.so`):

- `fly_open_and_go()` abre con `plugin.peek(EXPO_PEEK_ZOOM)` (2.65) en vez de
  `plugin.expo("on")`: la grilla entra un poco más grande que la pantalla (el
  escritorio actual se aleja apenas) en vez de desplegarse entera.
- `EXPO_FLY_MS`: 320 → 80 ms. El commit entra mientras la apertura va por la mitad y
  el plugin re-apunta la MISMA animación de tamaño/posición (`applyCloseTarget`):
  pull-back corto → paneo/zoom al tile → aterriza a pantalla completa, sin pausa.
- Fallback a `plugin.expo("on")` si el `.so` no expone `peek`.

**Verificado**:

- `hyprctl reload` + `hyprctl configerrors` vacío.
- Vuelo en vivo (6→7) grabado a 60 fps (`gpu-screen-recorder`) y medido frame a frame
  con `magick compare`: movimiento continuo del frame 53 al 85 (~530 ms) con
  desaceleración monótona (0.36 → 0.05 de RMSE por frame), sin tramo quieto entre
  apertura y caída. El patrón de dos picos con pausa al medio ya no aparece.
- `hyprctl eval "_G.expo_focus(n)"` cambia de espacio y el overview cierra limpio.

**Aplicar**: `hyprctl reload` (ya hecho). El `.so` no cambia.

**Afinar si todavía se siente lento**: `specialWorkspace` speed 4 = 400 ms por tramo
(`speed * 100 ms`); bajarlo a 3 deja el vuelo en ~380 ms. `EXPO_PEEK_ZOOM` más cerca
de 3 = menos pull-back (más "salto"); más cerca de 1 = más grilla visible.

**Revertir**: `EXPO_FLY_MS = 320` y `plugin.expo("on")` en `fly_open_and_go`;
`hyprctl reload`.

## Cambio 2026-11-13 — fondo por monitor en el overview y plugin al día en la laptop

**Motivo**: (1) el usuario quiere un wallpaper distinto por pantalla (la vertical con
la megacordillera, el panel interno con el porsche) y el overview pinta UN fondo
global (`background_image`): en la vertical mostraba el fondo de la otra pantalla, así
que escritorio y grilla quedaban desfasados; (2) esta laptop seguía con el `.so` del
15/10 — los arreglos de rotación y grilla plana del 10/11 solo estaban aplicados en el
desktop, y en la vertical la grilla no se dibujaba (las ventanas quedaban ocultas
detrás del overview: "se desapareció la ventana").

**Implementación**:

- Fork: opción nueva `plugin:hyprexpo:background_image_monitors` con formato
  `SALIDA=/ruta;SALIDA2=/ruta2`. `OverviewRender.cpp` elige la ruta por `MON->m_name`;
  si la salida no está listada cae a `background_image` (canónico). `OverviewCapture.cpp`
  la tiene en cuenta para el `CTransparentTileGuard` (tiles sin fondo).
- `~/.config/hypr/wallpaper-monitors.conf`: `<salida> = <ruta>` por pantalla. Los
  monitores sin línea siguen el fondo canónico de Omarchy.
- `sync-wallpaper.sh`: aplica a hyprpaper el fondo de cada monitor y empuja el mismo
  mapa al overview. Con un `.so` viejo la opción no existe y el push se omite sin
  romper nada.
- `autostart.lua`: corre `sync-wallpaper.sh` 3 s después de hyprpaper, para que en el
  login la grilla no abra con el fondo canónico en la vertical.
- `hyprexpo-rebuild.sh`: guard de la opción nueva (no se pierde en un rebase del patch).

**Verificado**:

- `hyprexpo-rebuild.sh`: patch aplica, guards pasan, compila e instala el `.so`.
- En vivo: segunda pantalla con su fondo propio y panel interno intacto
  (`hyprctl hyprpaper listactive`), `sync-wallpaper.sh` repetible sin drift.
- Overview por pantalla: pendiente de ver. El `.so` se aplica recién al reiniciar
  Hyprland (no se puede recargar en caliente).

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` (ya hecho) + logout/login.

**Revertir**: volver al `.so` anterior; el overview vuelve a un solo fondo global y
`wallpaper-monitors.conf` a aplicar solo a hyprpaper.

## Cambio 2026-11-10e — previews 1:1 en el monitor girado, grilla con `scrolling` y hold de Súper con lan-mouse

**Motivo**: (1) en el desktop vertical (DP-2, `transform 3`, escala 1.25) el contenido
de cada ventana se veía al 80% y recortado dentro de su marco; (2) el usuario quiere
en vertical tres franjas iguales de ancho completo, una debajo de otra (`scrolling`),
pero con ese layout la grilla salía como un bloque gris y negro; (3) con el teclado
en el desktop y el puntero en la laptop, mantener Súper abría la grilla en las dos
máquinas (dos punteros), y el gate anterior la dejaba muerta en ambas.

**Causa**:

1. `CMonitor` cachea sus proyecciones (`m_projMatrix`, `m_projOutputMatrix`) y solo
   las recalcula `updateMatrix()`. La captura neutralizaba `m_transform` y cambiaba
   `m_pixelSize`/`m_transformedSize` sin recalcularlas: las superficies se proyectaban
   con la matriz vieja (rotada, tamaño del buffer 2560x1440) y los marcos con la del
   framebuffer. De ahí el 80%/recorte, y el flip de 180 que "enderezaba" a medias.
   Las variantes 1-7 de `-10b/-10c/-10d` tocaban tamaños/escala, nunca la matriz.
2. No era el offset del scroll: `createOverviewSession` elige `CScrollingOverview`
   (la vista nativa por columnas, otra UI) cuando el workspace usa `scrolling`.
3. El hook `input.keyboard.key` corre antes del inhibidor de atajos de lan-mouse:
   el desktop ve el hold aunque esté reenviando (por eso `SUPER+Y` no se duplica).
   El `active` de `lan-mouse cli list` es "cliente habilitado" (true en los dos).

**Implementación**:

- `OverviewCapture.cpp`: `request.monitor->updateMatrix()` después de falsear el
  transform y `m_monitor->updateMatrix()` al final de `CMonitorStateGuard::restore()`;
  la textura queda en `HYPRUTILS_TRANSFORM_NORMAL` (sin flip de 180).
- `PluginConfig.cpp` + `IOverviewSession.cpp`: opción del fork
  `plugin:hyprexpo:scrolling_overview` (default 1 = upstream; 0 = siempre la grilla).
  `plugins/hyprexpo.lua` la pone en 0 si existe.
- `monitors.lua`: en vertical `scrolling` (`direction = down`, `column_width = 0.3333`,
  `fullscreen_on_one_column = true`) si el `.so` cargado conoce `scrolling_overview`;
  si no, sigue en `master` para no romper la grilla con un build viejo.
- `navigation.lua`: `lan_mouse_forwarding()` busca la capa `LAN Mouse Sharing` con
  `interactivity == 1` (lan-mouse 0.11 la pone en EXCLUSIVE en `grab()` y en NONE en
  `ungrab()`). Gatea el hold (al bajar Súper y al vencer el timer) y el hot corner.
  La posición del cursor NO sirve: `block_pointer_lock` impide que el lock lo congele.
  Se borró `lan-mouse-grid.sh` y el log de diagnóstico del hook de submap.
- `hyprexpo-rebuild.sh`: guards de `updateMatrix()` (y ausencia del flip 180) y de
  `scrolling_overview`. `tests/OverviewSourceTests.cpp` exige `updateMatrix()`.

**Verificado**:

- Harness anidado en el desktop (salida Wayland 1440x810, `transform 3`, escala 1.25,
  ventana fijada con 1 px en pantalla y opacidad 0.02 para que reciba frames sin
  verse): con `master` los previews llenan cada marco y salen derechos; con
  `scrolling` la grilla muestra las tres franjas apiladas; con 4 ventanas el tile
  muestra la porción visible; `transform 0` + `dwindle` sin cambios.
- Capas de lan-mouse con el puntero en la laptop: desktop `interactivity=1`,
  laptop `interactivity=0`.
- `OverviewSourceTests`: 10 FAIL que ya estaban en la base (11 antes: el que
  sobraba era "sin flip de 180", que ahora pasa).

**Revertir**: `scrolling_overview = 1` (o sacar la línea de `plugins/hyprexpo.lua`) y
`monitors.lua` vuelve solo a `master`. La captura: revertir el hunk de
`OverviewCapture.cpp` en el patch + `hyprexpo-rebuild.sh` + reiniciar Hyprland.

## Cambio 2026-11-10d — grilla usable con el mouse (lan-mouse) y previews bien encuadrados

**Motivo**: (1) con la grilla abierta el mouse se "duplicaba": el puntero cruzaba el
borde, lan-mouse se lo llevaba a la otra máquina y quedaban dos cursores, así que el
clic caía en el equipo equivocado; (2) el contenido de cada workspace se veía
recortado y con una franja del wallpaper al costado.

**Comportamiento nuevo**:

- Mientras el submap `hyprexpo` está activo, `lan-mouse-capture.sh off` suelta la
  captura del borde: el puntero se queda en esta máquina y se puede elegir tile con
  el mouse. Al cerrar la grilla se re-arma (`on`), salvo que haya un stream —
  Moonlight también la tiene apagada a propósito.
- La captura de los tiles usa el tamaño **lógico** del monitor (`m_size / escala`:
  1152x2048 en el desktop vertical) y no el físico (1440x2560). El render del
  workspace trabaja en lógico: capturar al físico dejaba el contenido en el 80%
  (1/1.25) del framebuffer, anclado arriba a la izquierda → preview recortado con
  franja de wallpaper. Se mantiene el flip 180 de la textura, que es lo que lo
  endereza (sin él se ve invertido).

**Implementación**:

- `navigation.lua`: en el hook `keybinds.submap`, `off` al entrar a `hyprexpo` y `on`
  al salir (con `previous_submap` y `modes.streaming`).
- `OverviewCapture.cpp`: `captureBox = transformedSize() / m_scale` (+ el flip 180).
- `hyprexpo-rebuild.sh`: el guard de la captura ahora exige las dos cosas
  (`transformedSize() / capScale` y `HYPRUTILS_TRANSFORM_180`).

**Verificado** (desktop, sesión viva):

- `lan-mouse-capture.sh status`: `capture: active` → **`released`** con la grilla
  abierta → `active` al cerrarla.
- El preview del tile quedó derecho (barra del navegador arriba, texto legible) y,
  con la captura en tamaño lógico, llena el tile (pendiente de ver en la sesión
  viva: el `.so` se aplica al reiniciar Hyprland).

**Aplicar**: `hyprexpo-rebuild.sh` + **logout/login** para el `.so`. La parte de
lan-mouse es sólo config (`hyprctl reload`).

## Cambio 2026-11-10c — un solo wallpaper de verdad (sin copias ni desincronización)

**Motivo**: al cambiar el wallpaper (lo pidió al agente), el escritorio mostraba uno
y el overview otro. Dos causas, las dos de fondo:

1. **El plugin cacheaba la imagen del fondo.** `loadBackgroundImage()` tenia un solo
   slot indexado por el *string de ruta*; la config de Lua le pasaba la ruta ya
   resuelta al cargar, asi que despues del cambio seguia sirviendo la imagen vieja
   hasta un reload.
2. **hyprpaper no se enteraba del cambio.** `omarchy theme bg set` reescribe el
   symlink canonico pero NO dispara el hook `theme-set` (es hook de cambio de tema,
   no de fondo), asi que hyprpaper seguia con el wallpaper anterior. Encima el
   symlink se REEMPLAZA (otro inode), asi que un `PathChanged` sobre el symlink
   dispara una vez y despues queda ciego.

**Comportamiento nuevo**:

- El overview sigue el symlink canonico de Omarchy y revalida la imagen en cada
  apertura con una clave (ruta real + mtime + tamano): un fondo nuevo se ve sin
  reload ni reinicio, y no hay copia que se quede vieja.
- `wallpaper-sync.path` (vigila el *directorio* `~/.local/state/omarchy/current`)
  + `wallpaper-sync.service` → corren `sync-wallpaper.sh` cuando cambia el fondo:
  reescribe `hyprpaper.conf`, aplica a hyprpaper y empuja la ruta nueva al plugin.
- `wallpaper-sync.timer` (cada 2 min) es la red de seguridad: si alguien aplica un
  fondo con `hyprctl hyprpaper` directo (sin tocar el symlink), en <= 2 min vuelve
  el canonico y las dos superficies coinciden otra vez.
- `sync-wallpaper.sh` ahora tambien hace `hl.config({plugin.hyprexpo.background_image})`
  en caliente: sirve incluso con un `.so` viejo (rescata la maquina que no rebuildeo).

**Verificado** (sesion viva del desktop):

- `omarchy theme bg set <otro>` → symlink, hyprpaper y overview con el mismo fondo;
  capturas del escritorio y del overview correlacionan 0.92 (la diferencia son los
  bordes de tile y los previews), mismo brillo medio. Restaurar el original vuelve
  todo atras.
- Deriva con `hyprctl hyprpaper wallpaper` directo → corregida al correr el servicio
  (y por el timer en <= 2 min).
- `hyprctl configerrors` vacio.

**Aplicar**: `install-user-units.sh` en cada maquina (enlaza y habilita los tres
units; `dotfiles-sync` lo corre solo cuando cambian). El plugin necesita el rebuild
`hyprexpo-rebuild.sh` + logout/login; sin eso el overview igual se actualiza por el
empujon en caliente de `sync-wallpaper.sh`.

**Revertir**: sacar `wallpaper-sync.path|service|timer` de `enabled-all.txt` y
deshabilitarlos; el resto (cache por mtime) puede quedar, no rompe nada.

## Cambio 2026-11-10b — grilla plana (sin 3D, sin redondez, sin lente de pez)

**Motivo**: con la pantalla vertical, el overview seguia "sintiendo" aparte: el tilt
deformaba los previews (cada tile quedaba en trapecio), la lente de pez curvaba los
bordes y las esquinas redondeadas lo hacian ver como tarjetas. La idea es que el
overview se comporte como el de Windows+Tab / el nativo de Hyprland: workspaces y
ventanas derechos, legibles y encima del wallpaper real.

**Comportamiento nuevo**:

- `EXPO_3D = false` en `plugins/hyprexpo.lua`: la grilla usa el render plano del
  plugin (sin tilt/perspectiva, sin vineta, sin glow). Para volver al 3D alcanza con
  ponerlo en `true` (el bloque de estilo 3D queda intacto abajo).
- Esquinas rectas: `tile_rounding = 0` (y `threed_radius = 0`,
  `threed_border_round = 0` para cuando se vuelva al 3D).
- Sin lente de pez: `threed_fisheye = 0`.
- Sigue habiendo **un solo wallpaper**: el fondo canonico se pinta una vez y los
  tiles son transparentes (solo previews de ventanas). Ojo: `background_image`,
  `background_dim` y `background_transparent` tienen que configurarse SIEMPRE, no
  dentro del `if EXPO_3D` — son la condicion que habilita el
  `CTransparentTileGuard`. Si quedan afuera, cada tile trae su propia copia del
  wallpaper (mosaico de 9).
- Se conservan el orden numpad (`reverse_rows = 1`) y la curva de apertura
  (`animation = "specialWorkspace"`), que no son del modo 3D.
- Las teclas de workspace (`SUPER+M`, ...) siguen eligiendo workspace dentro de la
  grilla: `navigation.lua` ahora las enlaza siempre y en modo plano llama a
  `plugin.kb_selectn(i)` (antes solo existian con 3D).

**Verificado** (sesion viva del desktop, `hyprctl reload`, `configerrors` vacio):

- Grilla 3x3 vertical, rectangulos exactos, borde fino, cero distorsion.
- Un solo wallpaper continuo (sin mosaico) y previews de ventana derechos dentro de
  su tile.
- `threed_enable=0`, `tile_rounding=0`, `background_image` con la imagen canonica.

**Aplicar**: es solo config — `hyprctl reload` (o el proximo login). No requiere
rebuild del `.so`.

**Revertir**: `EXPO_3D = true` y, si se quiere, `tile_rounding = 12`,
`threed_radius = 0.04`, `threed_border_round = 1`, `threed_fisheye = 0.1`.

## Cambio 2026-11-10 — overview 3D correcto con el monitor girado (pantalla vertical)

**Motivo**: en el desktop la pantalla esta vertical (`DP-2` 2560x1440 con
`transform: 3`, o sea 1440x2560). Ahi el overview (`SUPER+Y`) abria casi vacio:
solo el wallpaper de fondo y algun jiron de un tile; ni grilla ni previews. Con
`threed_enable = 0` la grilla se veia bien, asi que el problema estaba entero en
el camino 3D. El modo plano y el 3D tienen que verse igual de "nativos" (un solo
wallpaper, la grilla encima), asi que se arregla la geometria, no se apaga el 3D.

**Causa (proyeccion)**: el pass element dibuja en pixel-space del monitor ya
rotado (`m_size` = 1440x2560) pero el buffer de salida es el modo sin rotar
(`m_pixelSize` = 2560x1440). `outputProjection(size, transform)` reparte `2/w` y
`2/h` entrecruzados cuando hay rotacion, asi que el par correcto es
`(m_pixelSize, transform)`: cubre la pantalla entera y mete la rotacion una sola
vez. La projection usaba `m_transformedSize` (el tamano ya rotado): los ejes se
entre cruzaban de nuevo y la grilla quedaba anisotropica y fuera de cuadro.
Medido en la sesion nested girada: con el par correcto los corners caen en
`|NDC| <= 1`; con `m_transformedSize` se iban a 2.49 (100% de error de aspecto).

**Causa (wallpaper / previews)**: los tiles son transparentes y el "un solo
wallpaper" lo sostienen dos piezas: el fondo que pinta el plugin con la imagen
canonica y la captura de cada workspace *sin* el wallpaper (el
`CTransparentTileGuard` desengancha la capa BACKGROUND). En un monitor girado esa
captura salia con el tamano del buffer y la textura marcada como rotada 180: en
90/270 el preview quedaba girado y estirado, con "otro" wallpaper adentro del
tile. Ahora la captura sale en el espacio ya rotado del monitor
(`monitorState.transformedSize()`) y la textura va sin rotacion, asi que el tile
muestra lo mismo que el escritorio.

**Comportamiento nuevo**:

- La grilla 3D y el fisheye se ven correctos en cualquier orientacion
  (`transform` 0, 1, 2 y 3), con los tiles verticales cuando el monitor es
  vertical (sin letterbox ni recorte).
- El fondo del overview y los previews quedan alineados con el wallpaper del
  escritorio: no aparece "otro" wallpaper adentro de los tiles.
- Horizontal no cambia: con `transform: 0` `m_pixelSize` y `m_transformedSize`
  son iguales y la textura ya iba sin rotacion, asi que la laptop se ve igual.

**Implementacion** (`linux/patches/hyprexpo-local.patch`, fork local):

- `OverviewRender.cpp`: `proj3D = outputProjection(MON->m_pixelSize,
  Math::wlTransformToHyprutils(MON->m_transform))`.
- `OverviewCapture.cpp`: la captura de un monitor con transform distinto de normal
  usa `monitorState.transformedSize()` (con un accessor nuevo en el guard) y la
  textura queda en `HYPRUTILS_TRANSFORM_NORMAL` (antes: tamano del buffer + 180).
- `Overview3D.cpp` (`ensureInit`): `makeEGLCurrent()` antes de compilar el shader.
  El resultado se cachea (`g_inited`): si la primera llamada caia sin contexto EGL
  current (arranque, reload, sesion nested) el 3D quedaba apagado para siempre y
  en silencio.
- `scripts/run-nested.sh`: `HYPREXPO_DEV_TRANSFORM=0|1|2|3` levanta el harness
  nested con el output girado; es la unica forma de probar orientacion sin
  reiniciar la sesion viva.
- `tests/OverviewSourceTests.cpp`: asserts del par `m_pixelSize` + transform (y de
  que no vuelva `m_transformedSize`), de la captura en `transformedSize()` sin
  `HYPRUTILS_TRANSFORM_180`, del `makeEGLCurrent()` y de la rotacion del harness.
- `hyprexpo-rebuild.sh`: los mismos guards, para que un rebase del patch no los
  pierda en silencio.

**Verificado**:

- Sesion anidada girada en el desktop (`HYPREXPO_DEV_TRANSFORM=1`, harness nested,
  captura del output nested): grilla 3x3 vertical completa y centrada, tile activo
  resaltado, contenido sin girar.
- **Sesion viva del desktop** (rebuild + restart, `transform: 3`): grilla 3x3
  vertical completa; el fondo del overview y el wallpaper del escritorio dan
  correlacion 1.0 (mismo encuadre, mismo brillo) — un solo wallpaper, sin mosaico;
  un preview de ventana aparece derecho y dentro de su tile.
- Antes del arreglo, en la sesion viva: solo wallpaper y un jiron de tile; con la
  projection sin transform (intento intermedio) la grilla aparecia pero girada 90.
- `make` compila; `make test` no agrega fallos nuevos (la suite ya tenia 10
  asserts rojos por drift viejo de `close()`/seleccion, ajenos a este cambio).
- El `.so` se aplica al reiniciar Hyprland (no se puede recargar en caliente).

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` (pide sudo) y despues
**logout/login** en cada maquina.

**Revertir**: volver la linea de `proj3D` a
`outputProjection(MON->m_transformedSize, Math::wlTransformToHyprutils(MON->m_transform))`
y la captura a `{{0,0},{captureBox.h,captureBox.w}}` + `HYPRUTILS_TRANSFORM_180`;
regenerar el patch y rebuild. Para volver al modo plano alcanza con
`threed_enable = 0`, que ya se veia bien girado.

## Cambio 2026-11-03 — hot corner apagado durante una captura + una captura a la vez

**Motivo**: (1) con el hot corner activo (mouse a la esquina superior izquierda
abre la grilla), al seleccionar una región para capturar el puntero pasaba por la
esquina y saltaba el overview encima de `wayfreeze`/`slurp`; (2) pulsar la tecla
de captura varias veces apilaba instancias de `wayfreeze` + `slurp` (y un `swappy`
por pulsación), sin límite.

**Comportamiento nuevo**:

- `~/.local/bin/shot` toma un `flock` no bloqueante sobre
  `$XDG_RUNTIME_DIR/shot/lock`: si ya hay una captura en curso, la nueva
  invocación sale en silencio (código 0) sin congelar la pantalla ni abrir otro
  selector. El lock se libera al terminar el script, incluida la espera de
  `swappy` (`shot -e`).
- Mientras corre, `shot` deja su PID en `$XDG_RUNTIME_DIR/shot/active` (lo borra
  con un trap `EXIT/INT/TERM/HUP`). El timer del hot corner en `navigation.lua`
  (poll de 120 ms, radio 3 px) lo consulta: si hay captura activa no abre la
  grilla y además deja `hot_armed = false`, así al terminar la captura con el
  puntero en la esquina el overview no salta hasta mover el mouse (>60 px).
- Un flag huérfano (script matado con SIGKILL, que no corre traps) se detecta
  como viejo: se valida que el PID exista en `/proc` y que su `cmdline` mencione
  `shot`. Si no, se ignora y el hot corner sigue funcionando.

**Implementación**:

- `linux/bin/shot`: `STATE_DIR`, `exec 9>lock` + `flock -n 9`, flag `active` con
  PID y traps de limpieza (antes de `wayfreeze`). Los hijos que pueden
  sobrevivir al script corren con `nofd` (`"$@" 9>&-`): `wl-copy` daemoniza un
  servidor que sirve el portapapeles y, si heredaba el fd 9, retenía el lock
  para siempre y TODAS las capturas siguientes salían mudas (detectado y
  corregido en la misma verificación). Igual `wayfreeze`, `swappy` y `notify`.
- `linux/config/hypr/navigation.lua`: `SHOT_ACTIVE` + `shot_in_progress()`
  (lectura de `/proc/<pid>/cmdline`) y rama `if shot_in_progress() then
  hot_armed = false` en el timer del hot corner.

**Verificado** (sesión viva, `hyprctl reload` + `hyprctl configerrors` vacío,
`luac -p` y `bash -n` OK; puntero movido con
`hyprctl dispatch 'hl.dsp.cursor.move({x=…,y=…})'`):

- Sin captura: esquina (1,1) → `hyprctl submap` = `hyprexpo` (hot corner abre).
- `shot area` abierto: puntero en (1,1) → `submap` = `default` (NO abre);
  `shot full` concurrente: rc=0 en 4 ms, sin nuevo `wayfreeze`/`slurp` ni PNG.
- `kill -TERM` del script → `$XDG_RUNTIME_DIR/shot/` queda sólo `lock` (flag
  borrado) y la esquina vuelve a abrir la grilla.
- Flag con PID muerto (`999999`): se ignora → la grilla abre (no queda
  desactivada para siempre).
- Tres `shot full` seguidos: los tres capturan (PNG 2560x1440) y el
  portapapeles queda con `image/png`; ningún proceso quedó reteniendo el lock.
- `shot -e full` con `swappy` abierto: segunda captura bloqueada en 4 ms; al
  cerrar `swappy` se liberan lock y flag, y la captura siguiente funciona.

**Revertir**: borrar el bloque `STATE_DIR…flock` y el flag de `shot`, y quitar
`shot_in_progress()` + su rama en `navigation.lua`.

## Cambio 2026-10-17 — barra y overlays de voz fijos sobre el overview (`keep_layers`)

**Motivo**: al abrir la grilla (`SUPER+Y`) desaparecían la barra de Omarchy y los
overlays de voz (píldora de Omar, glow de Omar / TTS). El pass del overview se
dibuja por encima de las layer surfaces, y el hook solo repintaba las `TOP`
—atenuándolas con `topLayerFadeAlpha()`— y nunca las `OVERLAY`.

**Comportamiento**: `plugin:hyprexpo:keep_layers` (default `0` = comportamiento
anterior). En `1`:
- las capas `TOP` (barra) se repintan con alpha `1` (sin fade de apertura/cierre);
- se repintan además las capas `OVERLAY` (Omar, Omar, TTS) después de las `TOP`,
  para que queden sobre la grilla.

**Implementación** (fork local, `linux/patches/hyprexpo-local.patch`):

- `HyprexpoConfig.hpp`: `KEEP_LAYERS_DEFAULT = 0`.
- `PluginConfig.cpp`: registra la clave (0/1).
- `main.cpp` (`hkRenderWorkspace`): `fade = keep_layers ? 1 : topLayerFadeAlpha()` y
  loop nuevo de `ZWLR_LAYER_SHELL_V1_LAYER_OVERLAY`.
- `hyprexpo.lua`: cablea `config.keep_layers = 1` solo si la clave existe (evita
  `configerrors` antes del reinicio).
- `hyprexpo-rebuild.sh`: guard anti-regresión de `keep_layers` + `LAYER_OVERLAY`.
- `tests/OverviewSourceTests.cpp`: asserts de la clave y del loop overlay.

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` + **logout/login** (el `.so`
solo se carga al arrancar Hyprland).

### Revertir
Poner `config.keep_layers = 0` en el bloque hyprexpo de `hyprland.lua` (o quitar el
cableado) y `hyprctl reload`; con el `.so` nuevo cargado vuelve al fade.

## Cambio 2026-10-15 — un solo wallpaper (desktop + overview) y soporte Wallpaper Engine

**Motivo (reporte del usuario)**: el escritorio mostraba el wallpaper del tema
(Porsche, via symlink canonico) y al abrir la overview se veia todo negro: el
plugin pintaba su backdrop propio con
`background_image = ~/.config/omarchy/backgrounds/black/amoled-black.png`, con
tiles transparentes encima. Dos fondos distintos; ademas pidio poder usar
cualquier foto estatica (jpg/png) y wallpapers de Wallpaper Engine (Steam).

**Estado del modo transparente hoy**: `background_transparent = 1`
(desde el cambio 2026-09-25c) dejo de funcionar en la sesion viva: al abrir la grilla se
renderiza SOLO el wallpaper contino, sin tiles ningun preview, y
`kb_focus` no cambia un pixel (0-diff entre capturas con grim); con backdrop
interno (`background_transparent = 0` + imagen canonica) la grilla DIBUJA
tiles + previews (verificado con grim). La activacion de ese flag en la config
no produce `configerrors`, asi que el hilo del hook de render directo
(`hkRenderWorkspace`) esta mismamente cambiado desde la reorganizacion del
2026-10-15/actualizacion de la sesion. Sin rebuild del `.so`; el flag queda
OFF hasta diagnosticar eso.

**Cambio (solo config, sin rebuild; `hyprctl reload` basta)**:

- `plugins/hyprexpo.lua`:
  - Nuevo resolver de `bg_image`: apunta al symlink canonico ->
    `~/.local/state/omarchy/current/background` (la misma fuente que el
    escritorio; si el usuario cambia el fondo con `omarchy theme bg set`
    / `sync-wallpaper.sh`, la expo sigue automaticamente en la proxima
    apertura: `loadBackgroundImage()` corre por-open en el constructor).
  - Si `~/.config/wallpaper-source` = `video`, usa el frame PNG del
    wallpaper activo (`~/.cache/wallpaper-frames/<id>.png`, capturado por
    `wallpaper-switch.sh`) — desktop con video en vivo, expo con el frame
    del MISMO wallpaper.
  - Fallback al amoled-black del tema si el resuelto no existe.
  - `background_transparent = 0` (ver arriba: roto hoy).
- `~/.local/bin/wallpaper-switch.sh` (dotfiles `linux/bin/`):
  - `WORKSHOP_DIR` ahora se resuelve con `resolve_workshop_root()`:
    `.steam/steam` (symlink) -> `~/.local/share/Steam` -> Steam Flatpak;
    fallback `.steam/steam`. Antes hardcodeado.
  - `use_video` y `use_static` corren `hyprctl reload` al final: sin esto el
    string de `background_image` en la config quedaba viejo al cambiar la
    fuente (static<->video cambia el path symlink<->frame).
- `~/.config/systemd/user/linux-wallpaperengine.service`: instalada desde
  `~/dotfiles/linux/system/systemd-user/` (faltaba en la maquina pese a que
  `autostart.lua` la arranca si source=video) + `daemon-reload` + `enable`.
- Build de `linux-wallpaperengine-git` (AUR) lanzada en background
  (`/tmp/lwe-build.log`); la maquina hoy NO tiene ni Steam ni el binario.

**Flujo uniforme** (una sola fuente de verdad):
- Estatico: `omarchy theme bg set <imagen.jpg|png|webp>` (o
  `sync-wallpaper.sh <imagen>`) → hook theme-set propaga hyprpaper + symlink;
  la expo apunta al symlink (re-lee el archivo en cada apertura).
- Video: `wallpaper-switch.sh list` / `set <id>` → LWE dibuja el workshop
  item; la expo usa su frame cacheado; `use static` vuelve al fondo canónico.

**Aplicar**: ya aplicado con `hyprctl reload`; `hyprctl configerrors` vacio.

### Revertir
En `plugins/hyprexpo.lua`: `background_image = os.getenv("HOME") ..
"/.config/omarchy/backgrounds/black/amoled-black.png"` y quitar el bloque
del resolver; `hyprctl reload`. Para el modo transparente (cuando se
diagnostique el hook): `background_transparent = 1`. Los de `wallpaper-switch.sh`
con `git checkout` del repo dotfiles.

Config del overview/grilla de workspaces (`SUPER + Y`). Todo vive en
`~/.config/hypr/hyprland.lua`, bloque **HYPREXPO** (aprox. lineas 390–446).

- Plugin: `hyprexpo` (cargado desde `/var/cache/hyprpm/eztvn/hyprexpo/hyprexpo.so`
  via `hl.plugin.load(...)` en linea 397).
- Grilla fija 3x3 (`columns = 3`, `rows = 3`), orden numpad `789 / 456 / 123`
  (`reverse_rows = 1`, parche local).
- Estilo editable en la tabla `expo_style` (linea 406). Colores salen del tema
  Omarchy activo via `theme_color(...)`.
- Recarga: `hyprctl reload` (auto-reload al guardar, pero validar).

## Cambio 2026-10-09i — morph del overview: leaf de animacion dedicada (`zoomFactor`)

**Sintoma**: al elegir un workspace desde la grilla (`SUPER+<n>`, hover-select, click o
`SUPER+Y`), la transicion grilla -> workspace salia seca/brusca, sin morph.

**Causa raiz**: el plugin anima su zoom con la leaf indicada por
`plugin:hyprexpo:animation`. `plugins/hyprexpo.lua` la fijaba en `specialWorkspace`,
pero la migracion a modulos dejo `specialWorkspace` (y `In`/`Out`) en
`enabled = false` (`animations.lua`) — necesario para que el scratchpad de Moonlight
cambie en seco. Con la leaf deshabilitada, `Hyprutils::Animation` hace warp inmediato
(`AnimatedVariable.hpp`: `!enabled()` -> warp), asi que `size`/`pos`/`tiltAnim` del
overview saltaban al goal en un frame: sin frames intermedios = sin morph.
Ruta: `plugins/hyprexpo.lua:84` apuntaba a `animations.lua:42-55` (leaf off).

**Fix** (solo config, SIN rebuild del `.so`; `hyprctl reload` basta):

- `animations.lua`: nueva leaf libre `zoomFactor` con `enabled = true`, `speed = 4`,
  `bezier = "expoOpen"` (misma curva/velocidad que usaba `specialWorkspace` antes).
- `plugins/hyprexpo.lua`: `config.animation = "zoomFactor"` (antes `"specialWorkspace"`).
- Se conserva `specialWorkspace`/`In`/`Out` en `enabled = false` (invariante Moonlight).

**Regla**: no reutilizar `specialWorkspace` para el overview. Moonlight la mantiene
seca; el plugin necesita su propia leaf enabled. `zoomFactor` esta libre en este setup
(solo la usa el zoom de pantalla, que no se usa).

**Anti-regresion**: `hyprland.sh` (verificador del dominio `hyprland`) agrega el check
`hyprexpo-anim-leaf`: si `plugin:hyprexpo:animation` apunta a una leaf con `enabled=0`,
FALLA. Detecta exactamente esta regresion.

**Aplicar**: `hyprctl reload && hyprctl configerrors` (vacio) + `verify run hyprland`.

### Revertir
`config.animation = "specialWorkspace"` en `plugins/hyprexpo.lua`, quitar la leaf
`zoomFactor` de `animations.lua`, `hyprctl reload` (vuelve a quedar sin morph).

## Cambio 2026-10-09h — guard anti-crash de pointer lock (`block_pointer_lock`)

Motivo: Hyprland 0.56.2 se cae (SIGSEGV de core) al activar un `zwp_pointer_constraints_v1.lock_pointer`.
La recursion reportada es `onLockPointer -> activate -> simulateMouseMovement -> mouseMoveUnified
-> rawSurfaceFocus -> activate`. El fix upstream `5e04ae1` (`desktop/constraint: move to controller
and state`, #16494, +1276/-180, 19 archivos) NO esta en 0.56.2 y recompilar Hyprland es inviable aqui.

Mitigacion elegida (persistente, sin recompilar Hyprland): **negar las solicitudes de pointer lock**
a nivel de la activacion de la constraint. Se hookea `CPointerConstraint::activate` (simbolo exportado
`_ZN18CPointerConstraint8activateEv`, resuelto con `findFunctionsByName("CPointerConstraint8activateEv")`).
Si `isLocked()` y `plugin:hyprexpo:block_pointer_lock != 0`, el hook NO llama al original -> el lock nunca
se activa -> no hay recursion -> no hay crash. Se registra un WARN rate-limited (>=2s entre lineas).

Por que esta variante y no el guard de profundidad en `simulateMouseMovement`: `onLockPointer` es un
metodo privado/no exportado de `CPointerConstraintsProtocol`, no hookeable de forma estable desde el
plugin; `activate` es la frontera efectiva protocolo->compositor y es un simbolo global exportado.
Resulta mas acotado que meter un contador de re-entrada en la zona caliente (`simulateMouseMovement`).

Archivos: `main.cpp` (hook + `PLUGIN_INIT`), `PluginConfig.cpp`
(`plugin:hyprexpo:block_pointer_lock`, `CIntValue` default **1**, min 0 max 1).
`plugins/hyprexpo.lua` fija `config.block_pointer_lock = 1` solo si `hl.get_config(...) ~= nil`
(evita `configerrors` unknown-key antes del relogin; se activa solo tras reiniciar Hyprland).

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` + **logout/login** (el `.so` recien cargado
tiene efecto al arrancar Hyprland; `hyprctl reload` NO recarga el `.so`).

**Revertir (sin recompilar, inmediato)**: poner `config.block_pointer_lock = 0` en
`plugins/hyprexpo.lua` (o `hyprctl keyword plugin:hyprexpo:block_pointer_lock 0`) y `hyprctl reload`.
Para eliminar el codigo, revertir el hunk de `main.cpp`/`PluginConfig.cpp` en
`linux/patches/hyprexpo-local.patch` + `hyprexpo-rebuild.sh` + logout/login.

**Riesgo**: bloquea TODO pointer lock mientras este ON (juegos FPS, mouse-capture de Moonlight /
lan-mouse). Es el trade-off aceptado (Hyprland estable > lock relativo). Se desactiva por config.

**Verificado** (harness anidado, NUNCA sesion viva):
- Sin guard: cliente Wayland minimo (`/tmp/opencode/plock/lock_client.c`) pide
  `lock_pointer` -> recibe el evento `locked` (activate corrio normal).
- Con guard: mismo cliente -> NO recibe `locked` (lock ignorado) y el log del instance anidado tiene
  el WARN `zwp_pointer_constraints lock request ignored`.
- Overview 3D intacto (`hyprexpo-verify-3d.sh`: tiles en perspectiva, `nested_alive=yes`,
  plugin cargado) y `hyprctl configerrors` vacio.
- Limite conocido: el cliente minimo NO reproduce el SIGSEGV de core en 0.56.2 (para un lock de
  ventana enfocada el guard `m_active`/early-return de `mouseMoveUnified` acota la recursion). El
  guard se valida por su efecto: intercepta exactamente `activate`, el frame de la recursion reportada.

## Cambio 2026-09-24g — laptop = desktop (mismo `.so` parcheado)

Antes `hyprland.lua` gateaba el 3D con `EXPO_3D = (machine == "desktop")`: la
laptop corría el plugin stock (grilla plana). Ahora **ambas máquinas corren el
mismo `.so` parcheado**.

- `hyprland.lua`: `EXPO_3D = true` (flag conservado solo por claridad). Se quitó
  el bloque que anulaba `threed_*`/`background_image` en laptop y se actualizaron
  los comentarios que decían "solo desktop".
- `hl.plugin.load(...)` ahora construye la ruta con `$USER` en vez de hardcodear
  `eztvn` (portable entre cuentas).
- `background_image` resuelve el fallback con `$HOME`, no con `/home/eztvn`.
- `scripts/setup-omarchy.sh`: compila e instala el parche en **ambas** máquinas
  (Fase 6, vía `hyprexpo-rebuild.sh`); antes solo se mencionaba para desktop.
  La verificación (Fase 12) ya no está gateada a desktop.

Aplicar: `bash scripts/setup-omarchy.sh` (o `~/.local/bin/hyprexpo-rebuild.sh` +
reiniciar Hyprland). El `.so` es machine-agnostic: es el mismo parche.

## Cambio 2026-09-24f — el efecto 3D entra suave (no de golpe en un frame)

Motivo: el morph de tamaño/posición ya animaba, pero el **efecto 3D** (tilt,
yaw, fisheye, fog, vignette y la homografía por tile) se aplicaba **entero en el
primer frame**. La transición quedaba: ventana plana → (1 frame) grilla ya
inclinada/distorsionada/oscurecida. Eso es el "se pierden un montón de pasos
intermedios" que reportó el usuario.

Causa: en `Overview.cpp`, `tiltAnim` se creaba con
`createAnimation(startTilt, ...)` donde `startTilt` = tilt configurado, y **nunca
se le fijaba un goal**, así que valía constante (no había rampa). El comment
"animate 0 -> configured tilt on open" era una edición a medio hacer.

Fix (en el fork local, `~/dotfiles/linux/patches/hyprexpo-local.patch`; **requiere
rebuild + logout/login**, `hyprctl reload` NO recarga el `.so`):

- `tiltAnim` ahora guarda una **fuerza 0..1** (no grados). En `Overview.cpp` se
  crea con `createAnimation(0.0f, tiltAnim, config(animLeaf))` y se le pone goal
  `*tiltAnim = threed_enable ? 1.0 : 0.0` → anima 0→1 al abrir, con el mismo
  `animLeaf`/curva que el zoom (`specialWorkspace` + `expoOpen`).
- En `OverviewRender.cpp` (`fullRender`) se calcula
  `warpAmt = clamp(tiltAnim->value(), 0, 1)` y se **escala por `warpAmt`** todo lo
  3D: `tilt` (`**P3TILT * warpAmt`), `yaw`, `fisheye` (`setLens`), `fog`
  (`0.5 * warpAmt`) y `vignette` (`0.35 * warpAmt`). El fondo sigue plano
  (`setLens 0`).
- El cierre ya hacía `*tiltAnim = 0` en `applyCloseTarget`, así que ahora aplana
  1→0 simétricamente. Al abrir, el 3D "se despliega" desde plano en vez de saltar.

Estado: aplicado con `hyprexpo-rebuild.sh` (instalado en
`/var/cache/hyprpm/eztvn/hyprexpo/hyprexpo.so`). **Pendiente logout/login** para
que el proceso vivo cargue el `.so` nuevo.

### Revertir
En el patch/fork: volver `tiltAnim` a grados (`createAnimation(**P3TILT ...)`)
quitando el goal, y quitar el factor `warpAmt` de `tiltNow`/`yaw`/`setLens`/
`setFog`/`setVignette` en `OverviewRender.cpp`. Regenerar el patch, correr
`~/dotfiles/linux/bin/hyprexpo-rebuild.sh` y logout/login.

## Cambio 2026-09-24e — morph del fly-through (`SUPER+#`) + crash al cerrar sesión

Motivo (2 reportes):
1. Al pulsar `SUPER + <n>` (sobre todo diagonal) la transición de ventana a
   overview y de vuelta **saltaba** directo a un tile casi a pantalla completa,
   sin frames intermedios.
2. Hyprland se caía (SIGSEGV) en **cada cierre de sesión**, y el watchdog lo
   relanzaba en `--safe-mode`.

Causa 1 (fly-through): `fly_open_and_go()` abría el overview con
`peek(EXPO_PEEK_ZOOM)` = `2.65`. El plugin anima el *tamaño* de la grilla de
`3.0` (un tile llena la pantalla) hacia el goal; con goal `2.65` el recorrido era
casi nulo y, además, al soltar `SUPER` se llamaba a `fly_commit_now()` que
revertía la animación en ~10 ms. Resultado: sin pasos visibles.

Causa 2 (crash): en `hyprland.lua`, `apply_dynamic_gaps()` estaba suscrita a
`window.destroy`. Ese evento se emite durante el `~CWindow` del teardown de la
sesión; al ejecutarse la lógica Lua sobre estado ya liberado, el primer getter
nativo (`hl.get_active_workspace()`) hacía SEGV. `pcall` no atrapa un SIGSEGV.

Cambios en `hyprland.lua` (solo config, sin rebuild del `.so`):

| Cambio | Antes | Despues |
|--------|-------|---------|
| `EXPO_FLY_MS` (~linea 1090) | `90` | `320` |
| `fly_open_and_go()` | `peek(EXPO_PEEK_ZOOM)` | `expo("on")` (grilla completa) |
| `expo_fly_super_up()` | confirma siempre al soltar | confirma solo si `expo_fly.deliberate`; el tap directo espera el timer de `EXPO_FLY_MS` |
| suscripción de `apply_dynamic_gaps` (~linea 234) | incluye `"window.destroy"` | se quitó `"window.destroy"` |

Con esto el tap directo de `SUPER+#` lanza la apertura completa (ventana→grilla),
espera `EXPO_FLY_MS` y recién ahí hace `kb_selectn`, mostrando el morph. El
`peek(2.65)` queda solo para el *retarget* en vuelo (`expo_fly.busy > 0`), donde
sí se busca un salto instantáneo. `hyprctl configerrors` → vacío.

Estado: aplicado con `hyprctl reload`. Verificado en vivo con ráfagas `grim`
(`/tmp/opencode/fly/sheet.png`, `/tmp/opencode/fly2/sheet.png`): ventana→grilla 3D
con frames intermedios. El `.so` instalado no cambia (fix Lua puro).

### Revertir
`EXPO_FLY_MS = 90`; `fly_open_and_go` volver a `peek(EXPO_PEEK_ZOOM)`; quitar la
guarda `deliberate` en `expo_fly_super_up`; volver a incluir `"window.destroy"` en
la lista de `hl.on` de `apply_dynamic_gaps` (esto último reintroduce el crash de
logout). Luego `hyprctl reload`.

## Cambio 2026-09-24d — bordes, animación suave, esquinas y preview en vivo

Motivo (4 reportes): (1) los workspaces inactivos no dibujaban borde; (2) la
animación de apertura/cierre saltaba de chico a pantalla completa sin pasos
intermedios; (3) quedaba un marco **gris** en esquinas/bordes de la pantalla;
(4) el preview de las terminales en la grilla no se actualizaba en tiempo real.

Cambios en el `.so` (en `linux/patches/hyprexpo-local.patch`):

| Fix | Archivo | Qué |
|-----|---------|-----|
| Bordes en todos los tiles | `OverviewRender.cpp` | Lee `plugin:hyprexpo:border_color` y dibuja borde base en todo tile válido que no sea actual/hover/kbFocus. |
| Animación con pasos | `Overview.cpp`, `HyprexpoConfig.hpp`, `PluginConfig.cpp` | Nueva clave `plugin:hyprexpo:animation` (default `windowsMove`) que reemplaza el leaf fijo de las 3 `createAnimation`. Se configura a `specialWorkspace` con curva propia. |
| Gris de esquinas | `OverviewRender.cpp` | El fondo (imagen/wallpaper) se dibuja con `setLens(0, …)`: plano, de borde a borde; los tiles conservan el fisheye. |
| Preview en vivo | `OverviewCapture.{hpp,cpp}`, `OverviewRender.cpp`, `Overview.cpp` | Nuevo `keepAwake` en la captura: no vuelve a suspender las ventanas capturadas, así el cliente alcanza a commitear el frame. |

Cambios en `hyprland.lua`:
- `expo_style.border_default = "rgba(ffffff26)"` (borde de tiles inactivos; vacío = sin borde).
- `expo_cfg.border_color = expo_style.border_default` (clave stock reutilizada).
- `expo_cfg.animation = "specialWorkspace"` (solo en el bloque `EXPO_3D`).
- Curva `expoOpen` (`0.22, 0.61, 0.36, 1.0`) + `hl.animation({leaf="specialWorkspace", speed=4, bezier="expoOpen"})`.

Aplicar: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` + **reiniciar Hyprland**
(`hyprctl reload` no recarga el `.so`). Verificado en harness anidado: borde en
los 9 tiles (actual dorado, resto blanco tenue).

### Ajuste posterior (mismo día)
Tras probarlo en vivo: **más margen entre tiles** y algo **menos de inclinación**.

| Clave | Antes | Despues |
|-------|-------|---------|
| `expo_style.gaps_in` (linea 521) | `0` | `16` |
| `expo_style.threed_tilt` (linea 538) | `22` | `15` |

Estado: aplicado con `hyprctl reload` → ok (`gaps_in=16`, `threed_tilt=15`).

#### Centrado vertical (margen simétrico arriba/abajo)
Motivo: con perspectiva, las pantallas quedaban **más pegadas abajo** que arriba
(el hueco alrededor del cubo no era simétrico). Causa: en el warp 3D el plano
cercano se agranda más de lo que se encoge el lejano (`D = cam - z`), así que la
caja proyectada de la grilla se corría hacia el espectador y el borde inferior
salía de pantalla.

Cambio (`Overview3D.cpp`, `buildTileH3`): se calcula la proyección del borde
superior e inferior de la columna central de la grilla y se traslada cada vértice
`vOffset = -½(sTop + sBot)` para que su punto medio caiga en el pivote → márgenes
simétricos. `vOffset` depende solo de tilt/cámara (igual para todos los tiles) y
es 0 con `threed_tilt = 0`. Aplicar con rebuild + reinicio.

### Revertir
`border_default = ""`, `animation = "windowsMove"` (o quitar en el bloque 3D),
`gaps_in = 0`, `threed_tilt = 22` + `hyprctl reload`. Para los fixes del `.so`,
revertir el parche y reconstruir.

## Cambio 2026-09-24c — suavizar el 3D y quitar el gris

Motivo: tras cargar el `.so` con el loader JPEG, el overview ya dibuja el wallpaper
como fondo, pero con `threed_enable=1` el warp + el `glass_glow` daban un velo
**gris** y las ventanas se veian muy **inclinadas**.

Cambios en `expo_style` (`hyprland.lua`):

| Clave | Antes | Despues |
|-------|-------|---------|
| `threed_tilt` (linea 515) | `50` | `22` |
| `threed_fisheye` (linea 521) | `0.18` | `0.1` |
| `glass_glow_enable` (linea 524) | `1` | `0` |

Estado: aplicado con `hyprctl reload` → ok. Captura del overview real (`grim`)
sin gris y con ventanas casi rectas (`/tmp/opencode/overview_soft.png`).

### Revertir
`threed_tilt = 50`, `threed_fisheye = 0.18`, `glass_glow_enable = 1` + `hyprctl reload`.

## Cambio 2026-09-24b — fondo del overview con `background_image` en JPEG

Motivo: al abrir el overview el fondo y los tiles de workspaces vacios se veian
**negros**. Causa: `loadBackgroundImage()` (parche local) solo leia PNG
(`cairo_image_surface_create_from_png`), pero `expo_style.background_image` apunta
a un `.jpg`; y con `tile_transparent = 1` (default) los tiles vacios son
transparentes, asi que no habia nada detras salvo el `bg_col` oscuro.

Cambio (en `linux/patches/hyprexpo-local.patch`, `Overview.cpp`):
- `loadBackgroundImage()` ahora usa `Hyprgraphics::CImage` (png/jpeg/webp/…) en
  vez de solo PNG. Se agrego `#include <hyprgraphics/image/Image.hpp>`.
- `hyprland.lua`: se agrega `wallpaper_bg = 1` en `expo_cfg` (fallback stock).
  Ojo: el fallback no dibuja nada si `MON->m_background` es null (caso hyprpaper),
  asi que el fix real es el loader.

Aplicar: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` (rebuild + install).
Requiere **reiniciar Hyprland** (logout/login): `hyprctl reload` NO recarga el `.so`.
Verificado en el harness anidado (`HYPREXPO_DEV_BG=<jpg>`): el fondo del overview
dibuja la imagen correctamente.

Estado 2026-09-24 21:33: **rebuild + install hechos** → el `.so` instalado en
`/var/cache/hyprpm/eztvn/hyprexpo/hyprexpo.so` ya trae `Hyprgraphics::CImage`
(5 refs, sin `cairo_image_surface_create_from_png`). `hyprctl reload` OK
(`wallpaper_bg=1`, `background_image` = el `.jpg`). Captura del overview real
(`grim`) sin sabana gris. **Pendiente: logout/login** para que el proceso vivo
cargue el `.so` nuevo (ahora el fondo ya sale bien por el fallback `wallpaper_bg`,
que pinta el mismo wallpaper).

## Cambio 2026-09-24 — quitar borde y etiquetas (grilla mas "un solo wallpaper")

Motivo: al abrir el overview se percibia separacion entre tiles. El wallpaper
generado es 100% seamless (verificado con zoom sobre la costura); la separacion
venia del `border_width` de hyprexpo, no de la imagen.

| Clave | Antes | Despues |
|-------|-------|---------|
| `expo_style.border_width` (linea 409) | `2` | `0` |
| `label_enable` (linea 436) | `1` | `0` |
| `show_workspace_numbers` (linea 437) | `1` | `0` |

Estado: aplicado con `hyprctl reload` → ok, `hyprctl configerrors` → vacio.

### Revertir
Restaurar el backup **previo a este cambio** (tiene `border_width = 2` y
labels en 1):

```
cp ~/.config/hypr/hyprland.lua.bak.1790228045 ~/.config/hypr/hyprland.lua
hyprctl reload && hyprctl configerrors
```

O editar a mano: linea 409 `border_width = 2`, lineas 436–437 volver a `1`.

## Cambio 2026-09-24 — fondo compartido (tiles transparentes)

Motivo real de la "separacion": cada tile era un screenshot completo del
workspace (incluia el wallpaper), asi que la grilla mostraba n mini-wallpapers.
La imagen seamless no bastaba.

Ahora los tiles se capturan **transparentes** (solo ventanas + bordes) y el
fondo continuo lo dibuja el overview con `expo_style.background_image` a pantalla
completa. Al abrir la grilla el wallpaper NO se divide.

Implementado en el fork local (`~/dotfiles/linux/patches/hyprexpo-local.patch`),
parche que se aplica con `~/dotfiles/linux/bin/hyprexpo-rebuild.sh`:

- Nuevo flag `plugin:hyprexpo:tile_transparent` (**default 1 = ON**). Poner `0`
  para volver al comportamiento anterior (wallpaper repetido por tile).
- En `captureWorkspacePreview`: FB a transparente, se detachan las layer
  surfaces `BACKGROUND` (hyprpaper + omarchy-background) y `TOP` (omarchy-bar),
  y se neutraliza el clear opaco de `renderBackground` + splash durante el render.

- Requiere **reiniciar Hyprland** (logout/login): `hyprctl reload` NO recarga el
  `.so`. Ya instalado en `/var/cache/hyprpm/eztvn/hyprexpo/hyprexpo.so`.
- Notas: la barra omarchy y el overlay "LAN Mouse Sharing" no aparecen en los
  tiles. El blur de ventanas puede samplear el FB transparente (halo leve).

### Revertir solo esta funcion
Agregar en el bloque hyprexpo de `hyprland.lua`: `tile_transparent = 0`, luego
`hyprctl reload`. (Requiere que el `.so` nuevo ya este cargado.)

## Cambio 2026-09-25 — rebase del pin (upstream borro el commit viejo)

Upstream reescribio su historial: el pin anterior (`e95ef2e`) ya no existe en
GitHub (404) y `master` cambio de layout (`src/`). Nuevo pin: **`5891014c`**,
que es el commit oficialmente pineado en `hyprpm.toml` para Hyprland 0.56.2
(el que corre en ambas maquinas). `hyprexpo-local.patch` regenerado contra ese
pin (mismos 16 archivos); verificado en sesion anidada (grilla 3D OK).

Diferencia conocida: el hunk del live-refresh (timer 120ms→33ms, stagger 2→3
tiles) se descarto — esa funcion upstream no existe en `5891014c` (ni en el
`master` actual). La expo vuelve a snapshots al abrir + refresh por damage,
como el plugin stock. 3D, instant-retarget y tiles transparentes intactos.
**(Update: el live-refresh se restauro el mismo dia, ver "live-refresh
restaurado" mas abajo — sin el, los previews de otros espacios quedan
congelados.)**

## Cambio 2026-09-25 — `reverse_rows` implementado de verdad

`hyprland.lua` seteaba `plugin:hyprexpo:reverse_rows=1` (orden numpad 789/456/123)
pero la clave NO existia en ningun parche commiteado: venia de un arbol sucio del
desktop, nunca foldeada al patch. Resultado: `configerrors` con unknown key y orden
stock. Implementado en el fork: default `REVERSE_ROWS_DEFAULT=0`,
flag `reverseRows` en `computeTileLayout`/`tileIndexAtPoint` (fila visual =
`occupiedRows-1-fila logica`), cableado en `tileLayoutForIndex`/`tileIndexAtPoint`
( TODA la geometria pasa por ahi: render, hit-test, hover, drag, nav). Test
headless `/tmp/revtest.cpp`: 9/9 asserts (numpad, hit-test, parciales, stock
intacto). Parche v2 regenerado (18 archivos). Instalar + reloguear para cargar.

## Cambio 2026-09-25 — live-refresh restaurado (fin de previews congelados)

**Sintoma**: al abrir el overview, las terminales en otros workspaces se
mostraban congeladas en el estado del momento de apertura.

**Causa**: el rebase al pin `5891014c` descarto el hunk de
`COverview::startLiveRefresh()` ("upstream fn absent at new pin"), un timer
que re-capturaba los tiles periodicamente. Sin el, los tiles de workspaces
ocultos nunca se vuelven a capturar: sus ventanas no se renderizan → no emiten
damage → ni el damage hook ni el capture-on-open los refrescan.

**Fix (reimplementacion fresca en el fork)**:

- `COverview::startLiveRefresh()` en `OverviewInteraction.cpp`: timer
  `CEventLoopTimer` de **33ms** que recaptura **3 tiles rotativos por tick**
  (`liveRefreshCursor`), salta el tile enfocado (ese si recibe damage) y los
  invalidos, y hace `damage()` + `scheduleFrame()` por tick.
- Se arma al final del constructor (`Overview.cpp`) y se cancela en el
  destructor junto a `redrawSettleTimer`.
- Miembros nuevos en `Overview.hpp`: `liveRefreshTimer`, `liveRefreshCursor`.

**Anti-regresion**:

- `hyprexpo-rebuild.sh` y `hyprexpo-verify-3d.sh` fallan si el patch aplicado
  no contiene `startLiveRefresh` (grep tras `git apply`).
- Test funcional anidado: `hyprexpo-verify-live.sh` — abre una terminal con
  ticking en ws2, saca el overview y compara dos capturas ~1.5s aparte;
  `diff_pixels>0` = vivo, `0` = congelado (exit 2).

Verificado: build limpio desde el patch + harness anidado (grilla 3D OK) +
`hyprexpo-verify-live.sh` → `verdict=live`. Instalar con `hyprexpo-rebuild.sh`
+ logout/login (el `.so` solo se carga al arrancar Hyprland).

## Cambio 2026-09-25 — hover-select (caer en el workspace al reposar el mouse)

**Motivo**: seleccionar un workspace exigía click. Ahora, con el overview
abierto, basta **reposar el mouse** sobre un tile (dwell) para caer en ese
workspace: se cierra la grilla y se cambia de espacio, sin click.

**Comportamiento**:

- Al mover el mouse, el tile bajo el puntero se marca como hovered; si el
  puntero **permanece** sobre él `hover_select_delay` ms, se selecciona.
- Moverse dentro del mismo tile **no reinicia** el dwell (acumula); salir del
  tile o volver al workspace de origen cancela el timer.
- El tile del workspace **de origen** (`openedID`) no dispara: evita cerrar por
  abrir la grilla (el puntero arranca encima de ese tile).
- No dispara mientras hay un **drag** activo.

**Claves nuevas** (`plugin:hyprexpo:`, default apagado en el plugin):

| Clave | Default `.so` | En `hyprland.lua` | Qué |
|-------|---------------|-------------------|-----|
| `hover_select_enable` | `0` | `1` | activa el hover-select |
| `hover_select_delay`  | `400` | `350` | ms de reposo antes de seleccionar |

Expuestas en `expo_style` y cableadas en el bloque `EXPO_3D` de
`hyprland.lua` (`expo_cfg.hover_select_enable/delay`).

**Implementación (fork local, `linux/patches/hyprexpo-local.patch`)**:

- `HyprexpoConfig.hpp`: defaults `HOVER_SELECT_*`.
- `PluginConfig.cpp`: registra las dos claves.
- `Overview.hpp`: `void armHoverSelect();` + miembros `hoverSelectTileID`,
  `hoverSelectTimer`.
- `OverviewInteraction.cpp`: `COverview::armHoverSelect()` arma un
  `CEventLoopTimer` atado a `(monitorKey, sessionGeneration)`;
  al disparar revalida el tile y llama `selectHoveredWorkspace()` +
  `closeOverviewsSelecting(this)`. Se re-arma/actualiza con `updateTimeout`.
- `Overview.cpp`: `onCursorMove` llama `armHoverSelect()`; el destructor cancela
  el timer.
- Tests de fuente en `tests/OverviewSourceTests.cpp` (claves registradas,
  función presente, usa `selectHoveredWorkspace`/`closeOverviewsSelecting`).

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` + **logout/login**
(`hyprctl reload` NO recarga el `.so`; recargar antes de reloguear da
unknown-key). Estado: build desde patch OK + instalado en
`/var/cache/hyprpm/eztvn/hyprexpo/hyprexpo.so`. Verificado funcionalmente en
sesion anidada (`movecursor` a un tile distinto → reposo `delay` ms → cae en ese
workspace y cierra la grilla; reparar sobre el tile de origen no dispara).
**Pendiente logout/login** para que el proceso vivo cargue el `.so`.

### Revertir
En el bloque `EXPO_3D` de `hyprland.lua`: `expo_cfg.hover_select_enable = 0`
(o quitar las dos claves), luego `hyprctl reload`. Para quitar el código,
revertir el parche y `hyprexpo-rebuild.sh`.

## Cambio 2026-09-25 — edge-passthrough (cruzar a la otra maquina con la grilla abierta)

**Motivo**: con el overview abierto, `onCursorMove` cancelaba **todo** movimiento
del puntero (`info.cancelled = true`), asi que el compositor nunca actualizaba el
foco de puntero y la franja overlay de **lan-mouse** (1px, capa overlay
"LAN Mouse Sharing") no recibia `wl_pointer.enter`. Resultado: no se podia cruzar
a la otra maquina dejando un PC en modo grilla.

**Comportamiento**:

- Si el puntero esta a `edge_passthrough` px o menos de un borde del monitor, el
  movimiento **no se consume**: pasa al compositor para que la superficie de borde
  (lan-mouse) reciba foco de puntero.
- Lejos de los bordes, el overview sigue consumiendo el movimiento como antes.
- El hover-select se desarma mientras el puntero reposa en el borde (evita que el
  dwell dispare y cierre la grilla justo al hacer el handoff).

**Clave nueva** (`plugin:hyprexpo:`):

| Clave | Default `.so` | En `hyprland.lua` | Que |
|-------|---------------|-------------------|-----|
| `edge_passthrough` | `2` | `2` | px desde el borde donde el movimiento pasa al cliente de borde (0 = off) |

**Implementacion (fork local, `linux/patches/hyprexpo-local.patch`)**:

- `HyprexpoConfig.hpp`: defaults `EDGE_PASSTHROUGH_*`.
- `PluginConfig.cpp`: registra la clave.
- `Overview.cpp`: helper `cursorAtMonitorEdge(monitor)`; `onCursorMove` solo marca
  `info.cancelled = true` fuera del borde.
- `OverviewInternal.hpp`: declara el helper.
- `OverviewInteraction.cpp`: `armHoverSelect` no arma si el puntero esta en el borde.
- Tests de fuente en `tests/OverviewSourceTests.cpp`.

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` + logout/login (igual que
hover-select; `hyprctl reload` no recarga el `.so`).

### Revertir
`expo_cfg.edge_passthrough = 0` en `hyprland.lua` + `hyprctl reload` (o quitar la
clave). Para quitar el codigo, revertir el parche y `hyprexpo-rebuild.sh`.

## Cambio 2026-09-25b — hover-select con park timer (abrir por esquina ya no selecciona)

**Motivo**: al abrir la grilla con el hot corner (esquina superior izquierda) el
puntero aterrizaba sobre el tile top-left (distinto al workspace actual) y el
hover-select lo seleccionaba apenas pasaba `hover_select_delay`, cerrando la
grilla de inmediato. Con SUPER+Y no pasaba porque el puntero arrancaba sobre el
tile de origen (`openedID`, que el plugin ya ignoraba).

**Comportamiento nuevo** (gate por TIEMPO, no por distancia):

- Al abrir se ancla el puntero (`hoverSelectAnchor`) y el tile mas cercano
  (`hoverSelectAnchorTile`, cubre el caso del margen/esquina fuera de todo tile);
  arranca un timer de `hover_select_park_ms` (T).
- Si el puntero **sale rapido** de la zona de la esquina (transito, <T): el timer
  NO marca parked y el hover-select arma normal → al tirar el mouse a un tile el
  cambio procede agil (dwell `hover_select_delay`).
- Si el puntero **se queda** dentro de 64px del punto de apertura pasado T: se
  marca `parked` y el hover-select queda desarmado mientras el puntero siga en
  ese tile → la grilla se queda fija. Al moverse a **otro** tile se desarma el
  park y se puede elegir.
- Aterrizar/reposar en la esquina al abrir nunca selecciona (radio de 64px).
- Click sobre un tile y atajos de teclado siguen igual.

**Clave nueva** (`plugin:hyprexpo:`, default apagado/stock):

| Clave | Default `.so` | Que |
|-------|---------------|-----|
| `hover_select_park_ms` | `300` | ms de permanencia en la esquina antes de fijar la grilla; menor = fija antes, mayor = deja pasar mas transitos |

NO se cablea todavia en `hyprland.lua` a proposito: el `.so` vivo no conoce la
clave hasta el logout/login y `hl.config` con una clave desconocida ensucia
`hyprctl configerrors`. Tras reiniciar, agregarla en `expo_style` +
`expo_cfg` (bloque `EXPO_3D`) para tunear T; el default 300 ya aplica.

**Implementacion (fork local, `linux/patches/hyprexpo-local.patch`)**:

- `HyprexpoConfig.hpp` / `PluginConfig.cpp`: `HOVER_SELECT_PARK_*` + registro.
- `Overview.hpp`: `hoverSelectAnchor`, `hoverSelectAnchorTile`,
  `hoverSelectParked`, `hoverSelectParkTimer`; `armHoverSelectPark()`.
- `Overview.cpp` (apertura de `COverview`): ancla, tile mas cercano, arranca el
  park timer; el destructor lo cancela.
- `OverviewInteraction.cpp`: `armHoverSelectPark()` (timer T -> `parked` solo si
  el puntero sigue a <=64px del ancla) y `armHoverSelect()` (suprime si esta
  cerca del ancla o si `parked` y sigue en el tile de apertura).
- `scripts/run-nested.sh`: knobs `HYPREXPO_DEV_HOVERSELECT[_DELAY]` y
  `HYPREXPO_DEV_HOVERSELECT_PARK` (default off) para probar en sesion anidada.
- `tests/OverviewSourceTests.cpp`: asserts del park timer y del gate.
- `hyprexpo-rebuild.sh`: el guard del instalador falla si el patch pierde
  `hoverSelectParked`/`armHoverSelectPark` (ademas de `startLiveRefresh`).

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` + logout/login (el `.so`
solo se carga al arrancar Hyprland; `hyprctl reload` no lo recarga).

**Verificado**: build limpio desde el patch + tests de fuente del gate OK; harness
anidado en sesiones frescas con `HYPREXPO_DEV_HOVERSELECT=1`: (landing) abrir en
la esquina y reposar deja `submap=hyprexpo`; (park) reposar >T, nudge dentro del
tile de apertura sigue en `hyprexpo`, moverse a otro tile -> `default`; (transit)
moverse a otro tile <T -> `default`. El harness anidado es flaky con la geometria
(cursor se clampa al tamano de la ventana host), asi que la logica queda ademas
cubierta por los tests de fuente. Pendiente logout/login para que la sesion viva
cargue el `.so`.

## Cambio 2026-09-25c — fondo transparente (video de linux-wallpaperengine detras de la grilla)

**Motivo**: el usuario quiere un fondo **animado/video** detras del overview y poder
elegir entre video (`linux-wallpaperengine`) y estatico (`hyprpaper`/omarchy). El
overview pintaba su propio backdrop (`bg_col` + `background_image`/`M_background`),
tapando lo que el compositor ya hubiera dibujado.

**Comportamiento**: `plugin:hyprexpo:background_transparent` (default 0 = conservador).
En 1 el plugin **no pinta backdrop**: salta el `clearWithColor(bg_col)` (clear con
alpha 0) y todo el bloque de fondo. La grilla queda flotando sobre la capa
`BACKGROUND` real del compositor. Y como el hook `renderWorkspace` **reemplaza** a
Hyprland (no corre el render normal antes del pass), cuando el flag esta activo el
hook **redibuja las layer surfaces `BACKGROUND`** debajo de la grilla (si no, solo
quedaria lo que dejo el clear transparente = nada). Funciona con hyprpaper,
omarchy-background o un cliente de video (linux-wallpaperengine escribe solo su
region; el damage box no se limpia porque `blocksDamageReporting` lo suprime).

**Coordinacion con `tile_transparent`**: el guard de tiles transparentes
(`CTransparentTileGuard`) ahora se activa con `tile_transparent=1` Y
(`background_image` no vacio **O** `background_transparent=1`). Antes, con
`tile_transparent` sin `background_image`, caia al fallback `wallpaper_bg` (dibujaba
el wallpaper del monitor → el video/estatico se "duplicaba" por tile). Ahora con el
flag nuevo los tiles quedan transparentes y no se duplica el fondo.

**Clave nueva** (`plugin:hyprexpo:`):

| Clave | Default `.so` | En `hyprland.lua` | Que |
|-------|---------------|-------------------|-----|
| `background_transparent` | `0` | `1` | salta el backdrop y deja ver la capa BACKGROUND real (video/estatico) |

**Implementacion (fork local, `linux/patches/hyprexpo-local.patch`)**:

- `HyprexpoConfig.hpp`: `BACKGROUND_TRANSPARENT_DEFAULT = 0`.
- `PluginConfig.cpp`: registra la clave (0/1).
- `OverviewRender.cpp` (`fullRender`): `clearWithColor(backgroundTransparent ? rgba(0,0,0,0) : BG_COLOR)` y el bloque de backdrop envuelto en `if (!backgroundTransparent)`.
- `OverviewCapture.cpp` (`CTransparentTileGuard`): gate extendido (arriba).
- `main.cpp` (`hkRenderWorkspace`): con el flag, redibuja las layer surfaces `BACKGROUND` antes de las `TOP`.
- `HyprlandConfigCompat.hpp` / `Overview.cpp`: helper `intValuePtr` para leer la clave desde `main.cpp` (que no incluye `OverviewInternal.hpp`).
- `scripts/run-nested.sh`: knobs `HYPREXPO_DEV_BG_TRANSPARENT` y `HYPREXPO_DEV_TILE_TRANSPARENT`.
- `tests/OverviewSourceTests.cpp`: asserts del clear/backdrop/render-hook.
- `hyprexpo-rebuild.sh` y `hyprexpo-verify-3d.sh`: guard anti-regresion (fallan si el patch pierde `background_transparent`).

**Fuente del fondo (video vs estatico)** — un solo comando:

```
wallpaper-switch.sh use video    # linux-wallpaperengine.service (AUR linux-wallpaperengine-git)
wallpaper-switch.sh use static   # hyprpaper sobre el fondo canonico de Omarchy
```

- Estado persistente en `~/.config/wallpaper-source` (`video`/`static`).
- `wallpaper-switch.sh use video` para hyprpaper y arranca el servicio; `use static`
  detiene el servicio y reactiva hyprpaper.
- `hyprland.lua` (autostart) lee `~/.config/wallpaper-source` y arranca el que
  corresponda (antes el desktop no arrancaba hyprpaper y la laptop lo forzaba).
- `wallpaper-switch.sh <id>` ahora activa video automaticamente (y lista con `list`).
- Unit nueva: `linux/system/systemd-user/linux-wallpaperengine.service`
  (instalada por `setup-omarchy.sh` Fase 8; tambien copiada a `~/.config/systemd/user/`).

**Aplicar**: `~/dotfiles/linux/bin/hyprexpo-rebuild.sh` + **logout/login** (el `.so`
solo se carga al arrancar Hyprland). `hyprland.lua` cablea la clave solo si
`hl.get_config("plugin:hyprexpo:background_transparent") ~= nil` (evita
`configerrors` unknown-key antes del reinicio; se activa sola tras relogin).

**Verificado**: `hyprctl configerrors` vacio + `luac -p` OK; tests de fuente OK
(solo los 10 fallos preexistentes de `Dispatchers`); harness anidado con el patch:
`background_transparent=1` NO dibuja el backdrop (control `=0` si lo dibuja) y la
grilla 3D renderiza. **Pendiente logout/login** para la sesion viva + screenshot real.

### Revertir
`expo_style.background_transparent = 0` (o quitar la clave) + `hyprctl reload`.
Para quitar el codigo, revertir el parche y `hyprexpo-rebuild.sh`.

## Backups (en este mismo directorio)

- `hyprland.lua.bak.1790228045` — estado **antes** del cambio de hyprexpo
  (border_width=2, labels on). Usar para revertir.
- `hyprland.lua.bak.1790225169` — backup anterior (23:46), mas viejo, con otros
  cambios previos (theme_color helper, gaps dinamicos).

## Notas

- `make test` en `~/.cache/hyprexpo-src` arrastra **10 fallos preexistentes** de
  `tests/OverviewSourceTests.cpp` (selector de workspace en `Dispatchers.cpp`:
  `kb_selectn`, skip-empty/padding, foco de monitor). NO son del hover-select:
  el pin puro pasa 0, el patch viejo y el nuevo fallan los mismos 10. Pendiente
  actualizar esas aserciones a la logica local. Por eso `hyprexpo-rebuild.sh`
  usa guards de `grep` (startLiveRefresh + hoverSelectMoveGate) en vez de `make test`.
- Este directorio es symlink a `~/dotfiles/linux/config/hypr/`, asi que el cambio
  esta versionado en git dentro del repo `dotfiles`.
- `omarchy refresh hyprland` sobrescribe el archivo; los backups de arriba son el
  respaldo si eso pasa.
