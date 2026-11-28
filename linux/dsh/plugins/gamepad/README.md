# dsh-local-gamepad

Mando de Nintendo (Switch Pro Controller o Joy-Con por Bluetooth) como teclado
para la GUI web de DSH.

La regla del dueño: **las flechas del mando son exactamente las flechas del
teclado**. El plugin no navega la app por dentro: en cada pulsación emite un
`KeyboardEvent` real (`key`/`code` `"ArrowUp"`, `bubbles: true`,
`cancelable: true`) sobre `document.activeElement`, así responden los mismos
manejadores de teclado que con un teclado físico.

## Mapeo

| Mando | Qué hace |
| --- | --- |
| D-pad 12/13/14/15 | `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight` |
| A (0) | **sin mapeo**: el motor lo usa para el clic del puntero |
| B (1) | `Escape` |
| X (2) | `Backspace` |
| Y (3) | **sin mapeo**: el motor lo usa para abrir la grilla |
| **L1 / L (4)** | **sesión anterior** (conversación/agente anterior) |
| **R1 / R (5)** | **sesión siguiente** |
| ZL / L2 (6) | workspace anterior |
| ZR / R2 (7) | workspace siguiente |
| Select / − (8) | **sin mapeo**: lo usa el motor para el dictado |
| Start / + (9) | **nueva sesión**; si ya estás en una sesión vacía, abre el selector de carpeta para elegir el workspace de la próxima |
| L3 (10) | `Tab` |
| R3 (11) | `Enter` |
| Home (16) | **sin mapeo**: el motor lo usa para abrir la grilla |
| Palanca izquierda | sin mapeo por defecto (`sticks: true` la vuelve a poner como flechas) |

Las acciones de sesión y workspace no mandan teclas: usan los servicios del
cliente (`sessions`, `uiSession`, `uiWorkspace`, `workspaces`) para abrir la
sesión siguiente, la anterior, un workspace o una conversación nueva. La sesión
actual se detecta por la referencia `mainView` del controlador de sesiones.

**Start (nueva sesión)**: crea una sesión en el workspace actual. Si la sesión
actual ya está vacía (recién creada), abre el selector de carpeta del host y
registra/abre ese workspace. Antes de actuar espera 120 ms: si en ese tiempo
también se apretó Select (−), no hace nada, porque **− + + a la vez abre el
lanzador de Omarchy** (ese acorde lo resuelve el motor).

Al cambiar de sesión (L/R) se recorre esta cola, **sin repetir y solo con las
activas** (preguntas, verdes y trabajando; las inactivas quedan fuera y se
abren a mano): R va marcando las sesiones visitadas (por grupo) y salta siempre
a la primera que falta, así con cinco agentes trabajando los recorre a los
cinco antes de volver al inicio. Cuando una sesión cambia de grupo (termina, o
le llega una pregunta) vuelve a ser visitable. **L vuelve atrás por el
historial de visitas**, no a la última de la cola.

Sin foco en la pestaña el plugin no manda nada: si el lanzador o otra ventana
quedan encima, el mando no actúa acá detrás.

1. las que esperan una respuesta (pregunta o aprobación),
2. las que terminaron y todavía no abriste (el punto verde),
3. las que están trabajando, primero las que llevan más tiempo,
4. el resto por cierre más reciente.

Las archivadas, las vacías y las de subagentes quedan fuera. El estado de cada
sesión sale de `uiSession.sessionStatus`: `pendingInteraction`,
`completionUnread` y `running`.

Dentro de la ventana del arnés, el motor de Controller Typing **cede los
botones** (regla «Arnés DSH» con `yield`) para que no haya doble acción: deja
pasar solo **− (dictado)** y sigue moviendo el puntero con la palanca.

Mantener pulsado repite cada 140 ms (como el auto-repeat del teclado).

## Decisión sobre inputs y límites del teclado sintético

Las flechas se emiten **también** dentro de `input`, `textarea` y
`contenteditable`: eso es lo que pidió el dueño. A/B/X/Y/Tab/Shift+Tab también
se emiten siempre.

Límite real del navegador: un `KeyboardEvent` creado con `dispatchEvent` no
dispara la acción por defecto (no es `isTrusted`). Los `keydown` llegan a los
manejadores de DSH —que es lo que navega la GUI, el composer Lexical y los
menús— pero en un `<input>`/`<textarea>` nativo el caret no se mueve solo, ni
Backspace borra, ni Tab salta el foco. El plugin no reimplementa el editor:
emite la misma tecla que el teclado y deja que DSH la interprete.

Start no emite `/`: un evento sintético no inserta texto, así que no abriría el
menú de comandos. En su lugar enfoca el compositor real
(`[data-composer-input]`), solo si el foco no está en un campo y no hay un
diálogo o menú abierto.

## Configuración sin tocar el repo

Desde la consola del navegador, antes de que cargue el plugin:

```js
window.__DSH_GAMEPAD_CONFIG__ = {
  deadzone: 0.5,
  repeatMs: 200,
  sticks: false,
  dpad: { 12: null },      // apaga el botón 12
  buttons: { 3: null },    // apaga Y
};
```

Mapeos extra también se pueden reemplazar:

```js
window.__DSH_GAMEPAD_CONFIG__ = {
  buttons: { 6: { key: "PageDown", code: "PageDown" } }, // ZL/R2
};
```

## Prueba

No hace falta mando físico: `tests/gamepad.test.mjs` reemplaza
`navigator.getGamepads()` por un mando falso, monta la mitad cliente y verifica
los eventos emitidos.

```sh
node --test tests/gamepad.test.mjs
```

Cubre: D-pad arriba → `keydown`/`keyup` `ArrowUp`; flechas en textarea; repeat
a 140 ms; A/B/X/Y/L1/R1/Start; Start no escribe `/` al tipear; deadzone de la
palanca; configuración; desconexión; desmontaje limpio.

## Límites reales

- Chromium/WebKit solo ven mandos que el sistema expone; en Linux hace falta
  que el mando esté emparejado por Bluetooth y visible en `/dev/input` (o por
  hidraw). Sin mando conectado, `navigator.getGamepads()` devuelve `null`.
- Los eventos son `isTrusted: false`. La UI de DSH los procesa porque escucha
  `keydown`/`keyup` normales; un handler que exija `isTrusted` no respondería.
- Se usa el primer mando conectado; un segundo mando se ignora.
- El plugin solo existe en el navegador: no agrega tools ni UI.
