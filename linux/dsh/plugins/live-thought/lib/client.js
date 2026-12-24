/**
 * dsh-local-live-thought — client half.
 * Despliega el razonamiento visible y abre "Compañero" en la barra derecha:
 * se activa al mostrarse, se detiene al ocultarse, no persigue la lectura y
 * liga cada explicación con el fragmento de pensamiento que la originó.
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
		const CSS = `
.lt-root{height:100%;min-height:0;display:flex;flex-direction:column;box-sizing:border-box;color:var(--dsw-alias-label-primary,#ececf1);font-size:12.5px;line-height:1.55}
.lt-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px 8px}
.lt-lede{min-width:0;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:11.5px;line-height:1.45;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lt-status{flex:none;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:11.5px;line-height:1.45;white-space:nowrap}
.lt-error{flex:none;margin:0;padding:4px 16px 8px;color:var(--dsw-alias-state-danger-primary,#f2777a);font-size:11.5px;line-height:1.5;overflow-wrap:anywhere}
.lt-scroll{flex:1;min-height:0;overflow-y:auto;padding:4px 16px 20px}
.lt-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px}
.lt-item{margin:0}
.lt-item--user{display:flex;justify-content:flex-end}
.lt-time{display:block;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:11px;line-height:1.4;font-variant-numeric:tabular-nums}
.lt-text{margin:2px 0 0;color:var(--dsw-alias-label-primary,#ececf1);font-size:12.5px;line-height:1.65;overflow-wrap:anywhere;white-space:pre-wrap}
.lt-question-block{max-width:90%;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1,#2c2f36);border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
.lt-bubble-time{display:block;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:10.5px;line-height:1.4;font-variant-numeric:tabular-nums;text-align:right}
.lt-question{margin:2px 0 0;color:var(--dsw-alias-label-primary,#ececf1);font-size:12.5px;line-height:1.55;overflow-wrap:anywhere;white-space:pre-wrap}
.lt-source{margin:5px 0 0}.lt-source-summary{display:flex;align-items:center;gap:6px;min-height:24px;cursor:pointer;list-style:none;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:11px;line-height:1.45}
.lt-source-summary::-webkit-details-marker{display:none}
.lt-source-label{flex:none;font-weight:500}.lt-source-preview{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lt-source-chevron{flex:none;display:grid;place-items:center}details[open] .lt-source-chevron{transform:rotate(180deg)}
.lt-source-full{margin:6px 0 0;padding:4px 0 2px 10px;border-left:1px solid var(--dsw-alias-border-l2,#3b3e46);color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:11.5px;line-height:1.6;overflow-wrap:anywhere;white-space:pre-wrap}
.lt-now{flex:none;display:flex;align-items:center;gap:10px;padding:8px 12px 8px 16px;border-top:1px solid var(--dsw-alias-border-l1,#2c2f36)}
.lt-now-label{flex:none;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:10.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.lt-now-text{flex:1;min-width:0;color:var(--dsw-alias-label-primary,#ececf1);font-size:11.5px;line-height:1.45;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lt-jump{flex:none;display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 7px 0 8px;border:1px solid var(--dsw-alias-border-l2,#3b3e46);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#b9b9c2);font:inherit;font-size:11px;line-height:1;cursor:pointer;white-space:nowrap}
.lt-jump:hover{color:var(--dsw-alias-label-primary,#ececf1);border-color:var(--dsw-alias-border-l3,#4a4d57)}.lt-jump:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:1px}
.lt-note{margin:0;color:var(--dsw-alias-label-secondary,#b9b9c2);font-size:12px;line-height:1.65;overflow-wrap:anywhere}
.lt-composer{flex:none;display:flex;align-items:center;gap:6px;padding:10px 12px 12px 16px;border-top:1px solid var(--dsw-alias-border-l1,#2c2f36)}
.lt-input{box-sizing:border-box;flex:1;min-width:0;height:32px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,#3b3e46);border-radius:8px;background:var(--dsw-specific-input-major,#202226);color:var(--dsw-alias-label-primary,#ececf1);font:inherit;font-size:12.5px;line-height:1.4}
.lt-input::placeholder{color:var(--dsw-alias-label-secondary,#b9b9c2)}.lt-input:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:-1px}.lt-input[disabled]{opacity:.55;cursor:default}
.lt-send{width:32px;height:32px;flex:none;padding:0;display:grid;place-items:center;border:1px solid var(--dsw-alias-border-l2,#3b3e46);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#b9b9c2);cursor:pointer}
.lt-send:not([disabled]){border-color:transparent;background:var(--dsw-alias-state-business-primary,#6ea8fe);color:#0e1116}.lt-send:hover:not([disabled]){opacity:.88}.lt-send:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:1px}.lt-send[disabled]{opacity:.4;cursor:default}
.lt-header{width:28px;height:28px;padding:0;flex:none;display:grid;place-items:center;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#b9b9c2);cursor:pointer}
.lt-header:hover{color:var(--dsw-alias-label-primary,#ececf1);background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}.lt-header:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:1px}`;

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
			return h("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }, h("path", { d: "M2.5 4.2h7.2M2.5 8h5.1M2.5 11.8h8.8", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round" }), h("path", { d: "M12.2 2.8l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4z", fill: "currentColor" }));
		}
		function SendIcon() {
			return h("svg", { width: 15, height: 15, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }, h("path", { d: "M8 12.8V3.6M4.2 7.2L8 3.4l3.8 3.8", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" }));
		}
		function ChevronDown({ size = 11 }) {
			return h("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }, h("path", { d: "M4 6.2L8 10.2l4-4", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" }));
		}

		async function requestJson(path, init) {
			const response = await fetch(path, { cache: "no-store", ...init });
			const payload = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(payload?.message || payload?.error || `HTTP ${response.status}`);
			return payload;
		}
		const getState = (sessionId) => requestJson(`/thought/state?session=${encodeURIComponent(sessionId)}`);
		const setMode = (sessionId, enabled) => requestJson("/thought/mode", { method: "POST", headers: { "content-type": "application/json", "x-dsh-thought": "1" }, body: JSON.stringify({ sessionId, enabled }) });
		const askCompanion = (sessionId, text) => requestJson("/thought/ask", { method: "POST", headers: { "content-type": "application/json", "x-dsh-thought": "1" }, body: JSON.stringify({ sessionId, text }) });
		const clock = (ms) => {
			const date = new Date(Number(ms));
			return Number.isFinite(date.getTime()) ? date.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
		};

		/** Abre los bloques de razonamiento visibles que el harness dejó plegados. */
		function installAutoExpand() {
			if (typeof document === "undefined" || typeof MutationObserver === "undefined") return () => {};
			const seen = new WeakSet();
			let handle = 0;
			let last = 0;
			const scan = () => {
				handle = 0;
				last = Date.now();
				for (const row of document.querySelectorAll('[data-variant="think"]:not([data-expanded="true"])')) {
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
			observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-expanded", "hidden", "data-expanded"] });
			schedule();
			return () => {
				observer.disconnect();
				if (handle) {
					if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
					clearTimeout(handle);
				}
			};
		}

		function SourceDetails({ source }) {
			const preview = String(source ?? "").replace(/\s+/g, " ").trim();
			if (!preview) return null;
			return h("details", { className: "lt-source" },
				h("summary", { className: "lt-source-summary" }, h("span", { className: "lt-source-label" }, "Fragmento"), h("span", { className: "lt-source-preview" }, preview), h("span", { className: "lt-source-chevron" }, h(ChevronDown))),
				h("p", { className: "lt-source-full" }, source));
		}

		function CompanionPanel({ sessionId, useTabInfo }) {
			const [state, setState] = useState(null);
			const [problem, setProblem] = useState("");
			const [question, setQuestion] = useState("");
			const [asking, setAsking] = useState(false);
			const [pendingNew, setPendingNew] = useState(0);
			const scrollRef = useRef(null);
			const seenIdRef = useRef(null);
			const initializedRef = useRef(false);
			const waitingReplyRef = useRef(null);
			const tabInfo = typeof useTabInfo === "function" ? useTabInfo() : null;
			const visible = !tabInfo || tabInfo.tab?.visible !== false;

			useEffect(() => {
				if (!visible) return undefined;
				let alive = true;
				setMode(sessionId, true).catch((error) => {
					if (alive) setProblem(error instanceof Error ? error.message : "no se pudo iniciar el compañero");
				});
				return () => {
					alive = false;
					void setMode(sessionId, false).catch(() => {});
				};
			}, [sessionId, visible]);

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
			const latest = [...entries].reverse().find((entry) => entry.role === "companion" && entry.source) ?? [...entries].reverse().find((entry) => entry.role === "companion");

			useEffect(() => {
				const el = scrollRef.current;
				if (!el) return;
				const last = entries[entries.length - 1];
				if (!last) {
					initializedRef.current = true;
					seenIdRef.current = null;
					setPendingNew(0);
					return;
				}
				if (!initializedRef.current) {
					initializedRef.current = true;
					seenIdRef.current = last.id;
					setPendingNew(0);
					requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
					return;
				}
				if (seenIdRef.current === last.id) return;
				const index = seenIdRef.current ? entries.findIndex((entry) => entry.id === seenIdRef.current) : -1;
				const fresh = index >= 0 ? entries.slice(index + 1) : entries;
				const asked = fresh.some((entry) => entry.role === "user");
				const answered = fresh.some((entry) => entry.replyTo && entry.replyTo === waitingReplyRef.current);
				const fits = el.scrollHeight <= el.clientHeight + 8;
				if (asked || answered) {
					seenIdRef.current = last.id;
					if (answered) waitingReplyRef.current = null;
					setPendingNew(0);
					requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
					return;
				}
				if (fits) {
					seenIdRef.current = last.id;
					setPendingNew(0);
					return;
				}
				setPendingNew(fresh.length);
			}, [entries]);

			const jumpToNew = () => {
				const last = entries[entries.length - 1];
				if (last) seenIdRef.current = last.id;
				setPendingNew(0);
				if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
			};

			const submitQuestion = async (event) => {
				event.preventDefault();
				const text = question.trim();
				if (!text || asking) return;
				setAsking(true);
				try {
					const next = await askCompanion(sessionId, text);
					const user = [...next.entries].reverse().find((entry) => entry.role === "user");
					waitingReplyRef.current = user?.id ?? null;
					setState(next);
					setQuestion("");
					setProblem("");
				} catch (error) {
					setProblem(error instanceof Error ? error.message : "no se pudo preguntar");
				} finally {
					setAsking(false);
				}
			};

			const status = problem ? "sin conexión" : !state ? "conectando…" : state.error ? "error" : !state.enabled ? "iniciando…" : state.busy ? "explicando…" : state.running ? "pensando…" : state.pendingChars > 0 ? "preparando…" : "en espera";
			const ready = Boolean(state?.enabled);
			const note = !state ? "Preparando el compañero." : state.running || state.busy || state.pendingChars > 0 ? "El compañero está leyendo lo que piensa el agente." : "Cuando el agente empiece a pensar, acá vas a ver qué hace y hacia dónde va.";

			return h("div", { className: "lt-root", "data-live-thought": ready ? "on" : "off" },
				h("div", { className: "lt-head" }, h("span", { className: "lt-lede" }, "Lo que piensa el agente, explicado"), h("span", { className: "lt-status", role: "status" }, status)),
				problem || state?.error ? h("p", { className: "lt-error", role: "status" }, problem || state.error) : null,
				h("div", {
					className: "lt-scroll",
					ref: scrollRef,
					onScroll: (event) => {
						const el = event.currentTarget;
						if (el.scrollHeight - el.scrollTop - el.clientHeight >= 48) return;
						const last = entries[entries.length - 1];
						if (last) seenIdRef.current = last.id;
						setPendingNew(0);
					},
				}, entries.length === 0 ? h("p", { className: "lt-note" }, note) : h("ol", { className: "lt-list" }, entries.map((entry) => {
					if (entry.role === "user") {
						return h("li", { key: entry.id, className: "lt-item lt-item--user", "data-role": "user" },
							h("div", { className: "lt-question-block" }, h("time", { className: "lt-bubble-time", dateTime: new Date(entry.at).toISOString() }, clock(entry.at)), h("p", { className: "lt-question" }, entry.text)));
					}
					return h("li", { key: entry.id, className: "lt-item", "data-role": "companion" },
						h("time", { className: "lt-time", dateTime: new Date(entry.at).toISOString() }, clock(entry.at)), h("p", { className: "lt-text" }, entry.text), entry.source ? h(SourceDetails, { source: entry.source }) : null);
				}))),
				pendingNew > 0 && latest ? h("div", { className: "lt-now" },
					h("span", { className: "lt-now-label" }, "Ahora"),
					h("span", { className: "lt-now-text" }, latest.text),
					h("button", { type: "button", className: "lt-jump", onClick: jumpToNew, title: "Ir a las explicaciones nuevas" }, `${pendingNew} ${pendingNew === 1 ? "nueva" : "nuevas"}`, h(ChevronDown))) : null,
				h("form", { className: "lt-composer", onSubmit: submitQuestion },
					h("input", { className: "lt-input", type: "text", value: question, maxLength: 1200, placeholder: ready ? "Preguntale qué no entendés…" : "Preparando el compañero…", "aria-label": "Pregunta para el compañero", disabled: !ready || asking, onChange: (event) => setQuestion(event.target.value) }),
					h("button", { type: "submit", className: "lt-send", title: "Preguntar al compañero", "aria-label": "Preguntar al compañero", disabled: !ready || asking || !question.trim() }, h(SendIcon))));
		}

		function HeaderButton({ open }) {
			return h("button", { type: "button", className: "lt-header", title: "Abrir compañero del pensamiento", "aria-label": "Abrir compañero del pensamiento", onClick: open }, h(ThoughtIcon, { size: 16 }));
		}

		function apply(ctx) {
			ctx.effect(() => installStyles(), "live-thought: styles");
			ctx.effect(() => installAutoExpand(), "live-thought: unfold reasoning");
			ctx.effect(() => ctx.sidebarRightTabs.register({
				id: TAB_ID,
				kind: KIND,
				priority: "extension",
				title: () => "Compañero",
				guide: [{ id: "companion", order: 50, title: () => "Compañero", description: () => "Otro agente sigue y explica el pensamiento de éste, y responde tus dudas.", icon: ThoughtIcon }],
			}), "live-thought: sidebar type");
			ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register({ name: "sidebar.right.pane.tab", key: TAB_ID }, CompanionPanel));
			ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
				name: "conversation.session.header.utilities",
				id: "live-thought-open",
				order: 25,
				inject: () => ({ open: () => ctx.sidebarRight.openTab(KIND) }),
			}, HeaderButton));
		}
		exports.apply = apply;
		exports.inject = ["slots", "sidebarRight", "sidebarRightTabs"];
		return module.exports;
	},
});
