/**
 * dsh-local-agent-tab — client half.
 *
 * Dos cosas sobre los agentes de la barra lateral (cada sesión es un agente):
 *
 * 1. Tab / Shift+Tab abren el siguiente/anterior agente que pide atención:
 *    el que está trabajando (turno corriendo) o el que espera tu respuesta
 *    (pregunta, aprobación o revisión de plan). El orden es el de la lista
 *    de sesiones del host (recencia); al llegar al final vuelve al principio.
 *
 * 2. El punto de espera pasa de ámbar a verde: mismo punto del harness
 *    (`[data-state="warning"]` dentro de una fila de sesión) con el color de
 *    éxito del tema. No se agrega un punto nuevo: sería el mismo estado
 *    contado dos veces.
 *
 * Límites del atajo:
 *   - Con el foco en un campo de texto (el cuadro de mensaje) Tab sigue
 *     moviendo el foco: nadie salta de agente mientras escribe.
 *   - Diálogos, menús y listas abiertas conservan su Tab (el selector de
 *     modelo y los popups de comandos lo usan).
 *   - Ctrl/Alt/Meta + Tab quedan para el navegador y el sistema.
 */
window.__ModuleLoader__.load({
	id: "dsh-local-agent-tab",
	factory: () => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		/** Lo que ya está pidiendo teclas: diálogos, menús, combos abiertos. */
		const FOREGROUND = [
			'[role="dialog"]',
			'[role="alertdialog"]',
			'[role="menu"]',
			'[role="listbox"]',
		].join(",");
		/** Donde Tab tiene un trabajo propio: escribir o elegir un campo. */
		const EDITABLE = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

		/**
		 * El punto de "te está esperando" en verde. `color` y no `background`
		 * porque el punto del harness dibuja su círculo en el `::after` con
		 * `currentColor`; el token lo resuelve el tema (claro u oscuro).
		 */
		const CSS = [
			'[data-row-key^="session:"] [data-state="warning"]{',
			"color:var(--dsw-alias-state-success-primary,#3fb950)!important}",
		].join("");

		/** Sesión que se está mirando: la que retiene la vista principal. */
		function currentSessionId(list) {
			const rows = Object.values(list.byId);
			const found = rows.find((row) => (row.retainedBy?.mainView ?? 0) > 0);
			return found?.id;
		}

		/**
		 * Agentes que piden atención, en dos tramos: primero los que esperan
		 * tu respuesta (pregunta, aprobación, plan) y después los que están
		 * trabajando. Dentro de cada tramo manda el orden del host (recencia).
		 */
		function attentionIds(sessions, uiSession) {
			const list = sessions.list.getSnapshot();
			const statuses = uiSession.sessionStatus.getSnapshot();
			const waiting = [];
			const working = [];
			for (const id of list.ids) {
				const status = statuses.get(id);
				if (status === undefined) continue;
				if (status.pendingInteraction !== undefined) waiting.push(id);
				else if (status.running === true) working.push(id);
			}
			return { ids: [...waiting, ...working], current: currentSessionId(list) };
		}

		/** Siguiente/anterior con vuelta; `undefined` si no hay a dónde ir. */
		function step(ids, current, direction) {
			if (ids.length === 0) return undefined;
			const at = ids.indexOf(current);
			if (at === -1) return direction > 0 ? ids[0] : ids[ids.length - 1];
			const next = ids[(at + direction + ids.length) % ids.length];
			return next === current ? undefined : next;
		}

		function apply(ctx) {
			const get = (name) => (typeof ctx.get === "function" ? ctx.get(name) : ctx[name]);

			ctx.effect(() => {
				const style = document.createElement("style");
				style.dataset.plugin = "dsh-local-agent-tab";
				style.textContent = CSS;
				document.head.append(style);
				return () => style.remove();
			}, "dsh-local-agent-tab: punto verde de espera");

			const onKeyDown = (event) => {
				if (event.key !== "Tab" || event.defaultPrevented || event.isComposing || event.repeat) return;
				if (event.ctrlKey || event.altKey || event.metaKey) return;
				const target = event.target;
				if (target !== null && typeof target.closest === "function" && target.closest(EDITABLE) !== null) return;
				if (document.querySelector(FOREGROUND) !== null) return;

				const sessions = get("sessions");
				const uiSession = get("uiSession");
				const uiWorkspace = get("uiWorkspace");
				if (!sessions || !uiSession || !uiWorkspace) return;

				let destination;
				try {
					const { ids, current } = attentionIds(sessions, uiSession);
					destination = step(ids, current, event.shiftKey ? -1 : 1);
				} catch {
					return;
				}
				if (destination === undefined) return;

				event.preventDefault();
				event.stopPropagation();
				try {
					uiWorkspace.openSession(destination);
				} catch {
					// Una sesión que se fue entre la lectura y el clic no rompe la tecla.
				}
			};

			ctx.effect(() => {
				window.addEventListener("keydown", onKeyDown, true);
				return () => window.removeEventListener("keydown", onKeyDown, true);
			}, "dsh-local-agent-tab: Tab entre agentes");
		}

		exports.apply = apply;
		exports.inject = [];
		return module.exports;
	},
});
