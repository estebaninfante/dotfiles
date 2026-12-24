/**
 * dsh-local-live-thought — client half.
 *
 * 1. Despliega solo cada bloque de razonamiento visible del chat (el harness
 *    los abre plegados). No toca el plegado de resultados, herramientas ni
 *    turnos terminados.
 * 2. Agrega "Resumen en vivo" a la barra lateral derecha: un modo que, al
 *    activarse, pide al host un resumen breve de cada fragmento de
 *    pensamiento y los muestra en orden. También agrega un botón en el
 *    encabezado de la conversación para abrir el panel.
 */
window.__ModuleLoader__.load({
	id: "dsh-local-live-thought",
	factory: (require) => {
		const React = require("react");
		const h = React.createElement;
		const { useEffect, useRef, useState } = React;

		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const TAB_ID = "dsh-local-live-thought";
		const KIND = "live-thought";
		const STYLE_ID = "dsh-local-live-thought-style";

		const CSS = [
			".lt-root{height:100%;min-height:0;display:flex;flex-direction:column;box-sizing:border-box;color:var(--dsw-alias-label-primary,#ececf1);font-size:12.5px;line-height:1.55}",
			".lt-bar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:4px 12px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--dsw-alias-border-l1,#2c2f36)}",
			".lt-toggle{display:inline-flex;align-items:center;gap:8px;min-height:28px;color:var(--dsw-alias-label-primary,#ececf1);font:inherit;cursor:pointer;user-select:none}",
			".lt-toggle input{width:14px;height:14px;margin:0;flex:none;accent-color:var(--dsw-alias-state-business-primary,#6ea8fe);cursor:pointer}",
			".lt-toggle input:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:2px}",
			".lt-toggle[data-busy='true']{opacity:.55;cursor:default}",
			".lt-status{color:var(--dsw-alias-label-tertiary,#9a9aa3);font-size:11.5px;white-space:nowrap}",
			".lt-error{flex:none;margin:0;padding:8px 16px 0;color:var(--dsw-alias-state-danger-primary,#f2777a);font-size:11.5px;line-height:1.5;overflow-wrap:anywhere}",
			".lt-scroll{flex:1;min-height:0;overflow-y:auto;padding:12px 16px 28px}",
			".lt-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}",
			".lt-entry{margin:0}",
			".lt-time{display:block;color:var(--dsw-alias-label-tertiary,#9a9aa3);font-size:11px;line-height:1.4;font-variant-numeric:tabular-nums}",
			".lt-text{margin:2px 0 0;color:var(--dsw-alias-label-primary,#ececf1);font-size:12.5px;line-height:1.6;overflow-wrap:anywhere;white-space:pre-wrap}",
			".lt-note{margin:0;color:var(--dsw-alias-label-tertiary,#9a9aa3);font-size:12px;line-height:1.6;overflow-wrap:anywhere}",
			".lt-header{width:28px;height:28px;padding:0;flex:none;display:grid;place-items:center;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#b9b9c2);cursor:pointer}",
			".lt-header:hover{color:var(--dsw-alias-label-primary,#ececf1);background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}",
			".lt-header:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:1px}",
		].join("\n");

		function installStyles() {
			if (typeof document === "undefined") return;
			let style = document.getElementById(STYLE_ID);
			if (!style) {
				style = document.createElement("style");
				style.id = STYLE_ID;
				document.head.appendChild(style);
			}
			if (style.textContent !== CSS) style.textContent = CSS;
		}

		function ThoughtIcon({ size = 16 }) {
			return h(
				"svg",
				{ width: size, height: size, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" },
				h("path", { d: "M2.5 4.2h7.2M2.5 8h5.1M2.5 11.8h8.8", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round" }),
				h("path", { d: "M12.2 2.8l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4z", fill: "currentColor" }),
			);
		}

		async function requestJson(path, init) {
			const response = await fetch(path, { cache: "no-store", ...init });
			const payload = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(payload?.message || payload?.error || `HTTP ${response.status}`);
			return payload;
		}

		function getState(sessionId) {
			return requestJson(`/thought/state?session=${encodeURIComponent(sessionId)}`);
		}

		function setMode(sessionId, enabled) {
			return requestJson("/thought/mode", {
				method: "POST",
				headers: { "content-type": "application/json", "x-dsh-thought": "1" },
				body: JSON.stringify({ sessionId, enabled }),
			});
		}

		function clock(ms) {
			const date = new Date(Number(ms));
			if (!Number.isFinite(date.getTime())) return "";
			return date.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
		}

		/** Abre los bloques de razonamiento visibles que el harness dejó plegados. */
		function installAutoExpand() {
			if (typeof document === "undefined" || typeof MutationObserver === "undefined") return () => {};
			const seen = new WeakSet();
			let handle = 0;
			let last = 0;

			const scan = () => {
				handle = 0;
				last = Date.now();
				const rows = document.querySelectorAll('[data-variant="think"]:not([data-expanded="true"])');
				for (const row of rows) {
					if (seen.has(row) || row.getClientRects().length === 0) continue;
					const toggle = row.querySelector('[aria-expanded="false"]');
					if (!toggle || toggle.getClientRects().length === 0) continue;
					seen.add(row);
					toggle.click();
				}
			};

			const schedule = () => {
				if (handle) return;
				const wait = Math.max(0, 120 - (Date.now() - last));
				if (wait > 0) handle = setTimeout(scan, wait);
				else if (typeof requestAnimationFrame === "function") handle = requestAnimationFrame(scan);
				else handle = setTimeout(scan, 16);
			};

			const observer = new MutationObserver(schedule);
			observer.observe(document.documentElement, {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: ["aria-expanded", "hidden", "data-expanded"],
			});
			schedule();
			return () => {
				observer.disconnect();
				if (handle) {
					if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
					clearTimeout(handle);
				}
			};
		}

		function ThoughtPanel({ sessionId }) {
			const [state, setState] = useState(null);
			const [problem, setProblem] = useState("");
			const [busy, setBusy] = useState(false);
			const [stick, setStick] = useState(true);
			const scrollRef = useRef(null);

			useEffect(() => {
				let stopped = false;
				let timer = 0;
				const tick = async () => {
					let nextDelay = 1800;
					try {
						const next = await getState(sessionId);
						if (!stopped) {
							setState(next);
							setProblem("");
						}
						if (next && (next.enabled || next.running || next.summarizing)) nextDelay = 650;
					} catch (error) {
						if (!stopped) setProblem(error instanceof Error ? error.message : "sin conexión con el resumen");
					}
					if (!stopped) timer = setTimeout(tick, nextDelay);
				};
				tick();
				return () => {
					stopped = true;
					clearTimeout(timer);
				};
			}, [sessionId]);

			const entries = state?.entries ?? [];

			useEffect(() => {
				const el = scrollRef.current;
				if (!el || !stick) return;
				el.scrollTop = el.scrollHeight;
			}, [entries.length, stick]);

			const toggleMode = async (event) => {
				const wanted = Boolean(event.target.checked);
				setBusy(true);
				try {
					const next = await setMode(sessionId, wanted);
					setState(next);
					setProblem("");
				} catch (error) {
					setProblem(error instanceof Error ? error.message : "no se pudo cambiar el modo");
				} finally {
					setBusy(false);
				}
			};

			const status = problem
				? "sin conexión"
				: !state
					? "conectando…"
					: state.error
						? "error al resumir"
						: !state.enabled
							? "inactivo"
							: state.summarizing
								? "resumiendo…"
								: state.running
									? "pensando…"
									: state.pendingChars > 0
										? "preparando…"
										: "en espera";

			return h(
				"div",
				{ className: "lt-root", "data-live-thought": state?.enabled ? "on" : "off" },
				h(
					"div",
					{ className: "lt-bar" },
					h(
						"label",
						{ className: "lt-toggle", "data-busy": busy ? "true" : undefined },
						h("input", {
							type: "checkbox",
							checked: state?.enabled === true,
							disabled: !state || busy,
							onChange: toggleMode,
						}),
						h("span", null, "Resumir pensamiento"),
					),
					h("span", { className: "lt-status", role: "status" }, status),
				),
				problem || state?.error
					? h("p", { className: "lt-error", role: "status" }, problem || state.error)
					: null,
				h(
					"div",
					{
						className: "lt-scroll",
						ref: scrollRef,
						onScroll: (event) => {
							const el = event.currentTarget;
							setStick(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
						},
					},
					entries.length === 0
						? h(
								"p",
								{ className: "lt-note" },
								state?.enabled
									? "Esperando el primer fragmento de pensamiento."
									: "Activá “Resumir pensamiento” para seguir la dirección del agente mientras trabaja.",
							)
						: h(
								"ol",
								{ className: "lt-list" },
								entries.map((entry) =>
									h(
										"li",
										{ key: entry.id, className: "lt-entry" },
										h("time", { className: "lt-time", dateTime: new Date(entry.at).toISOString() }, clock(entry.at)),
										h("p", { className: "lt-text" }, entry.text),
									),
								),
							),
				),
			);
		}

		function HeaderButton({ open }) {
			return h(
				"button",
				{
					type: "button",
					className: "lt-header",
					title: "Abrir resumen en vivo",
					"aria-label": "Abrir resumen en vivo",
					onClick: open,
				},
				h(ThoughtIcon, { size: 16 }),
			);
		}

		function apply(ctx) {
			ctx.effect(() => installStyles(), "live-thought: styles");
			ctx.effect(() => installAutoExpand(), "live-thought: unfold reasoning");
			ctx.effect(
				() =>
					ctx.sidebarRightTabs.register({
						id: TAB_ID,
						kind: KIND,
						priority: "extension",
						title: () => "Resumen en vivo",
						guide: [
							{
								id: "summary",
								order: 50,
								title: () => "Resumen en vivo",
								description: () => "Sigue en vivo la dirección del pensamiento del agente.",
								icon: ThoughtIcon,
							},
						],
					}),
				"live-thought: sidebar type",
			);
			ctx.slots.inject("sidebar.right.pane.tab", () =>
				ctx.slots.register({ name: "sidebar.right.pane.tab", key: TAB_ID }, ThoughtPanel),
			);
			ctx.slots.inject("conversation.session.header.utilities", () =>
				ctx.slots.register(
					{
						name: "conversation.session.header.utilities",
						id: "live-thought-open",
						order: 25,
						inject: () => ({ open: () => ctx.sidebarRight.openTab(KIND) }),
					},
					HeaderButton,
				),
			);
		}

		exports.apply = apply;
		exports.inject = ["slots", "sidebarRight", "sidebarRightTabs"];
		return module.exports;
	},
});
