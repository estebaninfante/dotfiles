# dsh-local-composer-collapse

Agrega un botón rotulado (`Colapsar` / `Mostrar`, con chevron) a la izquierda de
los controles del composer de DSH Web. El botón pliega el cuadro de texto de
los prompts a una sola línea (con scroll interno) para que la conversación
quede legible mientras escribís. Al plegar queda a la vista la última línea,
donde está el cursor, para poder seguir escribiendo. El borrador no se toca:
el mismo botón lo vuelve a agrandar.

El estado del botón queda en `localStorage` (`dsh.composer.collapsed`), así que
sobrevive a un refresco de la página. El botón no se queda el foco al hacer
clic: se puede seguir escribiendo donde estaba el cursor.

## Cómo se aplica

Bundle `dsh-local-composer-collapse`, instalado en el perfil `web`. El cliente
registra una entrada en el slot `conversation.input.left`. El CSS usa los
atributos estables `data-composer-card`, `data-input-scroll` y
`data-composer-collapse` y `:has()`, sin tocar el DOM fuera del componente.

## Revertir

Desinstalar el bundle con el gestor de plugins de DSH (o quitar la fila
`local-composer-collapse` del perfil) y refrescar la página.
