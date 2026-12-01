# dsh-local-agent-tab

Tab entre agentes en dsh-web, y el punto de espera en verde.

- **Tab** abre el siguiente agente que pide atención: el que está trabajando
  (turno corriendo) o el que espera tu respuesta (pregunta, aprobación,
  revisión de plan). **Shift+Tab** va al anterior. El orden es el de la lista
  de sesiones del host; al final vuelve al principio.
- La fila del agente que espera respuesta muestra su punto **verde**
  (color de éxito del tema) en vez de ámbar. Es el mismo punto del harness,
  sin agregar otro.

Con el foco en el cuadro de mensaje, Tab sigue moviendo el foco: no salta de
agente mientras escribís. Diálogos, menús y listas abiertas conservan su Tab.

Solo mitad cliente (`./client`); el host no monta nada.

## Probar

1. Dejar dos sesiones, una con un turno corriendo y otra con una pregunta
   abierta (`ask_user_question`).
2. Desde el chat (sin foco en el cuadro de mensaje), Tab: abre la que pide
   atención; Shift+Tab vuelve.
3. La fila de la que pregunta se ve con punto verde y el texto de espera.

Requiere `dsh-web --restart` (plugin nuevo) y recargar la página una vez.
