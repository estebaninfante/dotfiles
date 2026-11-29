# Fork local de omarchy-menu-omni

Este plugin es un fork del original de filip-spaldon:

    https://github.com/filip-spaldon/omarchy-menu.git

Se tomó el 2026-11-28, cuando se dejó de seguir como plugin git (sin `.git`) y
pasó a vivirlo el repo: `~/.config/omarchy/plugins/omarchy-menu-omni` se copia
a `linux/config/omarchy/plugins/omarchy-menu-omni` con
`scripts/omarchy-sync.sh export`, y vuelve con `import`.

Motivo: los cambios locales se perdían en cada actualización del plugin.

## Qué se cambió y por qué

| Archivo | Cambio |
|---|---|
| `Usage.js` | Nuevo. Puntaje de uso por app: frecuencia con media vida de 21 días, desempate por lo más reciente, poda a 48 apps. |
| `Menu.qml` | `appUsage` en `state.json`, `recordAppUse` al lanzar o al cambiar a una app abierta, `smartFirst` para que las predichas abran la primera fila, y la tarjeta deja de estar anclada a la izquierda. |
| `Menu.qml` (panel) | El teclado queda en `Exclusive` mientras el menú está arriba, en vez del `Exclusive` breve seguido de `OnDemand`: con `OnDemand` la ventana de atrás conservaba el teclado y el mando (y el launcher no recibía las teclas). |
| `SettingsStore.qml` | Lee `appUsage` de `state.json`. |
| `tests/menu_unit_test.js` | Pruebas de `Usage.js`: decaimiento, orden, poda y armado de la primera fila. |

La posición horizontal centrada no es código: es `position` en
`~/.local/state/omarchy-menu-omni/style.json`.

## Actualizar desde el original

```sh
git clone https://github.com/filip-spaldon/omarchy-menu.git /tmp/omni-upstream
# comparar a mano los archivos de la tabla de arriba contra el fork
scripts/omarchy-sync.sh export && scripts/publish.sh --yes
```

No volver a instalarlo con `omarchy plugin add`: eso traería el original y
pisaría el fork.
