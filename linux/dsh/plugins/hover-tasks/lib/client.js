/**
 * dsh-local-hover-tasks — client half.
 *
 * La tarjeta que el harness muestra al pasar el mouse por una conversación
 * (título, carpeta, hace cuánto, estado) suma la lista de tareas de ese
 * agente con el estado de cada una: en curso, por revisar, abierta, fallada,
 * cancelada o cerrada.
 *
 * Los datos son los mismos de la pestaña "Tareas": `GET /tasks/list` por
 * carpeta, filtrado por sesión. Se lee una vez por carpeta cada 15 s: el
 * hover se repite todo el tiempo y el endpoint lista tareas, no la sesión.
 *
 * Cada tarea va en su propia tarjeta con un ícono por estado (el mismo del
 * harness, no un punto): tilde verde cerrada, ojo ámbar por revisar, carga
 * azul en curso, triángulo rojo fallada, raya gris cancelada y cola gris
 * abierta. La palabra del estado queda en el tooltip y para lectores de
 * pantalla; si el set de íconos no está, la tarjeta muestra la palabra.
 *
 * Si el agente no tiene tareas (o el endpoint no está), no agrega nada: la
 * tarjeta queda como estaba.
 */
window.__ModuleLoader__.load({
	id: "dsh-local-hover-tasks",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const React = require("react");
		const h = React.createElement;
		const { useEffect, useState } = React;
		/** Los íconos son del paquete de primitivas: si falta, cae a la palabra. */
		let primitives = null;
		try {
			primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		} catch (error) {
			primitives = null;
		}

		/** Los estados que más piden atención van arriba. */
		const RANK = { "en curso": 0, "por revisar": 1, abierta: 2, fallada: 3, cancelada: 4, cerrada: 5 };
		/** Cada estado tiene su ícono y su color; el texto queda de respaldo. */
		const LOOK = {
			"en curso": { icon: "IconLoadingOutlineRegular", tone: "run" },
			"por revisar": { icon: "IconEyeOutlineRegular", tone: "wait" },
			abierta: { icon: "IconQueueOutlineRegular", tone: "idle" },
			fallada: { icon: "IconWarningTriangleOutlineRegular", tone: "bad" },
			cancelada: { icon: "IconCloseOutlineRegular", tone: "idle" },
			cerrada: { icon: "IconCheckCircleOutlineRegular", tone: "ok" },
		};
		/** Cuántas tareas entran en la tarjeta antes del "+N más". */
		const MAX_VISIBLE = 6;
		const CACHE_MS = 15000;

		/** Última lista por carpeta; el hover se abre y cierra todo el tiempo. */
		const cache = new Map();

		const CSS = [
			".dsh-ht{display:flex;flex-direction:column;gap:6px;min-width:0;max-width:100%}",
			".dsh-ht-head{font-size:12px;line-height:16px;color:var(--dsw-alias-hovercard-label-tertiary,#8b8f98)}",
			".dsh-ht-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:5px;min-width:0}",
			".dsh-ht-card{display:flex;align-items:flex-start;gap:8px;min-width:0;padding:7px 9px;",
			"border:1px solid var(--dsw-alias-border-l2,#3b3e46);border-radius:9px}",
			".dsh-ht-icon{flex:none;display:grid;place-items:center;width:16px;height:16px;margin-top:1px;",
			"color:var(--dsw-alias-hovercard-label-tertiary,#8b8f98)}",
			".dsh-ht-icon[data-tone=\"ok\"]{color:var(--dsw-alias-state-success-primary,#3fb950)}",
			".dsh-ht-icon[data-tone=\"wait\"]{color:var(--dsw-alias-state-warn-primary,#d9a13b)}",
			".dsh-ht-icon[data-tone=\"bad\"]{color:var(--dsw-alias-state-error-primary,#f2777a)}",
			".dsh-ht-icon[data-tone=\"run\"]{color:var(--dsw-alias-state-business-primary,#6ea8fe)}",
			".dsh-ht-title{min-width:0;font-size:12px;line-height:16px;overflow:hidden;",
			"color:var(--dsw-alias-hovercard-label-secondary,#b9bdc6);display:-webkit-box;",
			"-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}",
			".dsh-ht-state{min-width:0;font-size:12px;line-height:16px;color:var(--dsw-alias-hovercard-label-tertiary,#8b8f98)}",
			".dsh-ht-more{font-size:12px;line-height:16px;color:var(--dsw-alias-hovercard-label-tertiary,#8b8f98)}",
		].join("");

		function sortTasks(tasks) {
			const weight = (task) => (RANK[task.status] ?? 9) * 1000 + (Number(task.turn) || 0);
			return [...tasks].sort((a, b) => weight(a) - weight(b));
		}

		async function loadWorkspace(cwd) {
			const hit = cache.get(cwd);
			if (hit !== undefined && Date.now() - hit.at < CACHE_MS) return hit.tasks;
			const response = await fetch(`/tasks/list?workspace=${encodeURIComponent(cwd)}`, {
				headers: { accept: "application/json" },
			});
			if (!response.ok) return [];
			const payload = await response.json().catch(() => ({}));
			const tasks = Array.isArray(payload?.tasks) ? payload.tasks : [];
			cache.set(cwd, { at: Date.now(), tasks });
			return tasks;
		}

		function apply(ctx) {
			const get = (name) => (typeof ctx.get === "function" ? ctx.get(name) : ctx[name]);

			ctx.effect(() => {
				const style = document.createElement("style");
				style.dataset.plugin = "dsh-local-hover-tasks";
				style.textContent = CSS;
				document.head.append(style);
				return () => style.remove();
			}, "dsh-local-hover-tasks: estilos");

			/** Carpeta de trabajo de la sesión: las tareas viven por carpeta. */
			const cwdOf = (sessionId) => {
				const sessions = get("sessions");
				const row = sessions?.list?.getSnapshot?.()?.byId?.[sessionId];
				return typeof row?.cwd === "string" ? row.cwd : "";
			};

			function HoverTasks(props) {
				const sessionId = props?.sessionId;
				const [tasks, setTasks] = useState(null);

				useEffect(() => {
					if (typeof sessionId !== "string" || sessionId === "") {
						setTasks([]);
						return undefined;
					}
					const cwd = cwdOf(sessionId);
					if (cwd === "") {
						setTasks([]);
						return undefined;
					}
					let alive = true;
					loadWorkspace(cwd)
						.then((all) => {
							if (!alive) return;
							setTasks(all.filter((task) => task.sessionId === sessionId));
						})
						.catch(() => {
							if (alive) setTasks([]);
						});
					return () => {
						alive = false;
					};
				}, [sessionId]);

				if (!Array.isArray(tasks) || tasks.length === 0) return null;
				const ordered = sortTasks(tasks);
				const visible = ordered.slice(0, MAX_VISIBLE);
				const hidden = ordered.length - visible.length;
				return h(
					"div",
					{ className: "dsh-ht", "data-hover-tasks": "" },
					h("div", { className: "dsh-ht-head" }, ordered.length === 1 ? "1 tarea" : `${ordered.length} tareas`),
					h(
						"ul",
						{ className: "dsh-ht-list" },
						visible.map((task) => {
							const status = String(task.status ?? task.state ?? "");
							const look = LOOK[status] ?? null;
							const Icon = look !== null && primitives !== null ? primitives[look.icon] : null;
							return h(
								"li",
								{ key: String(task.id), className: "dsh-ht-card", "data-status": status },
								Icon !== null && Icon !== undefined
									? h(
										"span",
										{
											className: "dsh-ht-icon",
											"data-tone": look.tone,
											role: "img",
											"aria-label": status,
											title: status,
										},
										h(Icon, { size: 14 }),
									)
									: h("span", { className: "dsh-ht-state" }, status),
								h("span", { className: "dsh-ht-title", title: task.title ?? "" }, task.title ?? ""),
							);
						}),
					),
					hidden > 0 ? h("div", { className: "dsh-ht-more" }, `+${hidden} más`) : null,
				);
			}

			ctx.slots.inject("sidebar.session.row.hover", () =>
				ctx.slots.register(
					{ name: "sidebar.session.row.hover", id: "local-hover-tasks", order: 40 },
					HoverTasks,
				),
			);
		}

		exports.apply = apply;
		exports.inject = ["slots"];
		return module.exports;
	},
});
