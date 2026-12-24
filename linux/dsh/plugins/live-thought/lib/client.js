/**
 * dsh-local-live-thought — client half.
 *
 * 1. Despliega solo cada bloque de razonamiento visible del chat (el harness
 *    los abre plegados). No toca herramientas ni turnos terminados.
 * 2. Agrega "Compañero" a la barra lateral derecha: otro agente, rápido, que
 *    lee el pensamiento en vivo, explica qué hace y hacia dónde va, enseña lo
 *    que no es obvio y responde las preguntas de la persona.
 * 3. Agrega un botón en el encabezado de la conversación para abrir el panel.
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
			".lt-status{color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:11.5px;white-space:nowrap}",
			".lt-error{flex:none;margin:0;padding:8px 16px 0;color:var(--dsw-alias-state-danger-primary,#f2777a);font-size:11.5px;line-height:1.5;overflow-wrap:anywhere}",
			".lt-scroll{flex:1;min-height:0;overflow-y:auto;padding:12px 16px 20px}",
			".lt-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:13px}",
			".lt-entry{margin:0}",
			".lt-time{display:block;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:11px;line-height:1.4;font-variant-numeric:tabular-nums}",
			".lt-who{color:var(--dsw-alias-label-secondary,#b9b9c2)}",
			".lt-text{margin:2px 0 0;color:var(--dsw-alias-label-primary,#ececf1);font-size:12.5px;line-height:1.62;overflow-wrap:anywhere;white-space:pre-wrap}",
			".lt-question{margin:2px 0 0;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:12.5px;line-height:1.55;overflow-wrap:anywhere;white-space:pre-wrap}",
			".lt-note{margin:0;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:12px;line-height:1.65;overflow-wrap:anywhere}",
			".lt-composer{flex:none;display:flex;align-items:center;gap:6px;padding:10px 12px 12px 16px;border-top:1px solid var(--dsw-alias-border-l1,#2c2f36)}",
			".lt-input{box-sizing:border-box;flex:1;min-width:0;height:30px;padding:0 9px;border:1px solid var(--dsw-alias-border-l2,#3b3e46);border-radius:7px;background:var(--dsw-specific-input-major,#202226);color:var(--dsw-alias-label-primary,#ececf1);font:inherit;font-size:12.5px;line-height:1.4}",
			".lt-input::placeholder{color:var(--dsw-alias-label-secondary,#b9b9c2)}",
			".lt-input:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:-1px}",
			".lt-input[disabled]{opacity:.6;cursor:default}",
			".lt-send{width:30px;height:30px;flex:none;padding:0;display:grid;place-items:center;border:1px solid var(--dsw-alias-border-l2,#3b3e46);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#b9b9c2);cursor:pointer}",
			".lt-send:hover:not([disabled]){color:var(--dsw-alias-label-primary,#ececf1);border-color:var(--dsw-alias-border-l3,#4a4d57)}",
			".lt-send:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:1px}",
			".lt-send[disabled]{opacity:.4;cursor:default}",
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

		function SendIcon() {
			return h(
				"svg",
				{ width: 15, height: 15, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" },
				h("path", { d: "M8 12.8V3.6M4.2 7.2L8 3.4l3.8 3.8", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" }),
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

		function askCompanion(sessionId, text) {
			return requestJson("/thought/ask", {
				method: "POST",
				headers: { "content-type": "application/json", "x-dsh-thought": "1" },
				body: JSON.stringify({ sessionId, text }),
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

		function CompanionPanel({ sessionId }) {
			const [state, setState] = useState(null);
			const [problem, setProblem] = useState("");
			const [busy, setBusy] = useState(false);
			const [stick, setStick] = useState(true);
			const [question, setQuestion] = useState("");
			const [asking, setAsking] = useState(false);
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
						if (next && (next.enabled || next.running || next.busy)) nextDelay = 650;
					} catch (error) {
						if (!stopped) setProblem(error instanceof Error ? error.message : "sin conexión con el compañero");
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

			const submitQuestion = async (event) => {
				event.preventDefault();
				const text = question.trim();
				if (!text || asking || !state?.enabled) return;
				setAsking(true);
				try {
					const next = await askCompanion(sessionId, text);
					setState(next);
					setQuestion("");
					setProblem("");
				} catch (error) {
					setProblem(error instanceof Error ? error.message : "no se pudo preguntar");
				} finally {
					setAsking(false);
				}
			};

			const status = problem
				? "sin conexión"
				: !state
					? "conectando…"
					: state.error
						? "error"
						: !state.enabled
							? "inactivo"
							: state.busy
								? "explicando…"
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
						h("span", null, "Activar compañero"),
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
									? "El compañero está mirando lo que piensa el agente. Las explicaciones van a aparecer acá."
									: "Activá el compañero para que otro agente te explique en vivo qué está pensando el agente, hacia dónde va y lo que no entiendas.",
							)
						: h(
								"ol",
								{ className: "lt-list" },
								entries.map((entry) => {
									const fromUser = entry.role === "user";
									return h(
										"li",
										{ key: entry.id, className: "lt-entry", "data-role": entry.role },
										h(
											"time",
											{ className: "lt-time", dateTime: new Date(entry.at).toISOString() },
											clock(entry.at),
											fromUser ? h("span", { className: "lt-who" }, " · vos") : null,
										),
										h("p", { className: fromUser ? "lt-question" : "lt-text" }, entry.text),
									);
								}),
							),
				),
				h(
					"form",
					{ className: "lt-composer", onSubmit: submitQuestion },
					h("input", {
						className: "lt-input",
						type: "text",
						value: question,
						maxLength: 1200,
						placeholder: state?.enabled ? "Preguntale qué no entendés…" : "Activá el compañero para preguntar",
						"aria-label": "Pregunta para el compañero",
						disabled: !state?.enabled || asking,
						onChange: (event) => setQuestion(event.target.value),
					}),
					h(
						"button",
						{
							type: "submit",
							className: "lt-send",
							title: "Preguntar al compañero",
							"aria-label": "Preguntar al compañero",
							disabled: !state?.enabled || asking || !question.trim(),
						},
						h(SendIcon),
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
					title: "Abrir compañero del pensamiento",
					"aria-label": "Abrir compañero del pensamiento",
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
						title: () => "Compañero",
						guide: [
							{
								id: "companion",
								order: 50,
								title: () => "Compañero",
								description: () => "Otro agente sigue y explica el pensamiento de éste, y responde tus dudas.",
								icon: ThoughtIcon,
							},
						],
					}),
				"live-thought: sidebar type",
			);
			ctx.slots.inject("sidebar.right.pane.tab", () =>
				ctx.slots.register({ name: "sidebar.right.pane.tab", key: TAB_ID }, CompanionPanel),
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
