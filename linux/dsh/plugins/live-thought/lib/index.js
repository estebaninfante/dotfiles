/**
 * dsh-local-live-thought — host half.
 *
 * Sigue el razonamiento en vivo del agente raíz (agent/assistant-stream) y,
 * cuando el usuario activa el modo en la barra lateral, pide en paralelo a un
 * modelo rápido un resumen breve de cada fragmento nuevo. No escribe en la
 * sesión ni cambia el turno: sólo publica estado por HTTP para la UI.
 *
 * Rutas (loopback, servidas por webServer):
 *   GET  /thought/state?session=<id>  estado, resumenes y actividad
 *   POST /thought/mode                { sessionId, enabled }
 */
const SESSION_ID = /^[A-Za-z0-9:._-]{8,160}$/;
const MAX_BODY = 16 * 1024;
const MAX_PENDING = 8000;
const MAX_ENTRIES = 200;
const CHUNK_CHARS = 1200;
const IDLE_MS = 700;
const TIMEOUT_MS = 25000;
const DEFAULT_PROVIDER = "opencode-go";
const DEFAULT_MODEL = "deepseek-v4.1-flash";

const SYSTEM_PROMPT =
	"Sos un lector de pensamiento en vivo. Recibís el fragmento nuevo del razonamiento de un agente que trabaja y la dirección resumida hasta ahora. Escribí en español una o dos frases muy breves, en presente y sin preámbulo, que digan qué está considerando, decidiendo o hacia dónde va. Resumí sólo el fragmento nuevo; no repitas lo ya resumido. No inventes. Si el fragmento es código, comandos o datos, describí su propósito en lenguaje llano. Sin markdown, sin viñetas, sin comillas.";

function sendJson(res, status, payload) {
	res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
	res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size > MAX_BODY) {
				reject(new Error("body-too-large"));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			try {
				resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
			} catch (error) {
				reject(error);
			}
		});
		req.on("error", reject);
	});
}

function isRootSession(session) {
	const header = session?.header;
	if (!header) return true;
	if (header.origin === "subagent") return false;
	if ((header.delegationDepth ?? 0) > 0) return false;
	return true;
}

function cleanSummary(text) {
	return String(text ?? "")
		.replace(/\r/g, "")
		.replace(/^[\s>*#-]+/gm, "")
		.replace(/\n+/g, " ")
		.replace(/\s{2,}/g, " ")
		.trim()
		.slice(0, 480);
}

function messageOf(error) {
	return String(error?.message ?? error ?? "desconocido").slice(0, 240);
}

export function apply(ctx, config = {}) {
	const provider = String(config?.provider || DEFAULT_PROVIDER);
	const model = String(config?.model || DEFAULT_MODEL);
	const sessions = new Map();
	let messageSeq = 0;

	function ensure(sessionId) {
		let state = sessions.get(sessionId);
		if (state) return state;
		state = {
			sessionId,
			enabled: false,
			running: false,
			summarizing: false,
			error: "",
			entries: [],
			seq: 0,
			pending: "",
			timer: null,
			controller: null,
		};
		sessions.set(sessionId, state);
		return state;
	}

	function snapshot(state) {
		return {
			sessionId: state.sessionId,
			enabled: state.enabled,
			running: state.running,
			summarizing: state.summarizing,
			error: state.error,
			pendingChars: state.pending.length,
			entries: state.entries.map((entry) => ({ id: entry.id, at: entry.at, text: entry.text })),
			model: { provider, model },
		};
	}

	/** Una llamada auxiliar: no toca el historial ni el turno del agente. */
	async function generate(sessionId, state, fragment) {
		const llm = typeof ctx.get === "function" ? ctx.get("llm") : ctx.llm;
		if (!llm || typeof llm.prepareCall !== "function") throw new Error("el harness no expone el servicio de modelos");
		const controller = new AbortController();
		state.controller = controller;
		const timeout = setTimeout(() => controller.abort(new Error("tiempo agotado")), TIMEOUT_MS);
		try {
			const prepared = await llm.prepareCall(
				{ provider, model, maxTokens: 160, temperature: 0.2 },
				controller.signal,
				(controls, info) => {
					const efforts = info?.reasoning?.efforts ?? [];
					const low = efforts.find((effort) => effort?.id === "low") ?? efforts.find((effort) => effort?.id === "minimal");
					return low ? { ...controls, reasoningEffort: low.id } : controls;
				},
			);
			const previous = state.entries.length ? state.entries[state.entries.length - 1].text : "";
			const input = `Dirección anterior: ${previous || "(sin resumen todavía)"}\n\nFragmento nuevo:\n${fragment}`;
			const message = {
				id: `thought-${Date.now()}-${++messageSeq}`,
				role: "user",
				content: [{ type: "text", text: input }],
				source: { kind: "user" },
			};
			const options = {
				...prepared.config,
				messages: [message],
				system: SYSTEM_PROMPT,
				sessionId,
				purpose: "thought-summary",
				signal: controller.signal,
			};
			let out = "";
			for await (const chunk of prepared.stream(options)) {
				if (chunk.type === "text-delta") {
					out += chunk.text;
					continue;
				}
				if (chunk.type === "finish" && (chunk.reason?.kind === "error" || chunk.reason?.kind === "aborted")) {
					throw new Error(chunk.reason.failure?.message || "la llamada se interrumpió");
				}
			}
			const summary = cleanSummary(out);
			if (!summary) throw new Error("el modelo no devolvió resumen");
			return summary;
		} finally {
			clearTimeout(timeout);
			if (state.controller === controller) state.controller = null;
		}
	}

	function schedule(sessionId, delay) {
		const state = sessions.get(sessionId);
		if (!state || !state.enabled || state.summarizing) return;
		if (state.timer) clearTimeout(state.timer);
		state.timer = setTimeout(() => {
			state.timer = null;
			void flush(sessionId);
		}, Math.max(0, delay));
	}

	async function flush(sessionId) {
		const state = sessions.get(sessionId);
		if (!state || !state.enabled || state.summarizing) return;
		if (!state.pending.trim()) return;
		const text = state.pending.slice(0, CHUNK_CHARS);
		state.pending = state.pending.slice(text.length);
		state.summarizing = true;
		state.error = "";
		let failed = false;
		try {
			const summary = await generate(sessionId, state, text);
			state.entries.push({ id: `thought-${sessionId}-${++state.seq}`, at: Date.now(), text: summary });
			if (state.entries.length > MAX_ENTRIES) state.entries.splice(0, state.entries.length - MAX_ENTRIES);
		} catch (error) {
			state.pending = (text + state.pending).slice(-MAX_PENDING);
			if (state.enabled) {
				state.error = messageOf(error);
				failed = true;
			}
		} finally {
			state.summarizing = false;
			if (state.enabled && !failed && state.pending.trim()) schedule(sessionId, 0);
		}
	}

	function noteReasoning(sessionId, delta) {
		const state = ensure(sessionId);
		state.pending = (state.pending + delta).slice(-MAX_PENDING);
		if (!state.enabled || state.summarizing) return;
		if (state.pending.length >= CHUNK_CHARS) schedule(sessionId, 0);
		else schedule(sessionId, IDLE_MS);
	}

	function setEnabled(sessionId, enabled) {
		const state = ensure(sessionId);
		state.enabled = Boolean(enabled);
		state.error = "";
		if (state.enabled) {
			if (state.pending.trim()) schedule(sessionId, 0);
			return;
		}
		if (state.timer) {
			clearTimeout(state.timer);
			state.timer = null;
		}
		if (state.controller) state.controller.abort();
	}

	// El razonamiento llega por deltas del proveedor, antes de que exista un
	// mensaje durable. Éste es el único punto que ve el texto mientras piensa.
	ctx.on("agent/assistant-stream", ({ agent, frame }) => {
		const session = agent?.session;
		if (!session || !isRootSession(session)) return;
		const state = ensure(session.id);
		if (frame.type === "start") {
			state.running = true;
			return;
		}
		if (frame.type === "end") {
			state.running = false;
			if (state.enabled) schedule(session.id, 0);
			return;
		}
		if (frame.type !== "chunk") return;
		const chunk = frame.chunk;
		if (chunk.type === "reasoning-delta") {
			state.running = true;
			const delta = String(chunk.text ?? "");
			if (delta) noteReasoning(session.id, delta);
			return;
		}
		if (chunk.type === "text-delta" || (chunk.type === "block-end" && chunk.block?.type === "reasoning")) {
			state.running = false;
			if (state.enabled) schedule(session.id, 0);
			return;
		}
		if (chunk.type === "finish") {
			state.running = false;
			if (state.enabled) schedule(session.id, 0);
		}
	});

	ctx.on("session/event", (session, event) => {
		if (!isRootSession(session)) return;
		if (event.type !== "assistant/message" && event.type !== "assistant/attempt" && event.type !== "turn/end") return;
		const state = sessions.get(session.id);
		if (!state) return;
		state.running = false;
		if (state.enabled) schedule(session.id, 0);
	});

	function registerRoute(path, handlers) {
		ctx.effect(
			() =>
				ctx.webServer.register({
					kind: "exact",
					path,
					handler: async (req, res) => {
						const method = req.method ?? "GET";
						const handler = handlers[method];
						if (!handler) return sendJson(res, 405, { error: "method-not-allowed" });
						if (method === "POST" && req.headers["x-dsh-thought"] !== "1") return sendJson(res, 403, { error: "forbidden" });
						try {
							await handler(req, res);
						} catch (error) {
							sendJson(res, 500, { error: "thought-failed", message: messageOf(error) });
						}
					},
				}),
			`live-thought: route ${path}`,
		);
	}

	registerRoute("/thought/state", {
		GET: async (req, res) => {
			const url = new URL(req.url ?? "/", "http://127.0.0.1");
			const sessionId = (url.searchParams.get("session") ?? "").trim();
			if (!SESSION_ID.test(sessionId)) return sendJson(res, 400, { error: "missing-session" });
			sendJson(res, 200, snapshot(ensure(sessionId)));
		},
	});

	registerRoute("/thought/mode", {
		POST: async (req, res) => {
			const body = await readJsonBody(req);
			const sessionId = String(body?.sessionId ?? "").trim();
			if (!SESSION_ID.test(sessionId)) return sendJson(res, 400, { error: "missing-session" });
			setEnabled(sessionId, body?.enabled === true);
			sendJson(res, 200, snapshot(ensure(sessionId)));
		},
	});

	ctx.effect(() => () => {
		for (const state of sessions.values()) {
			if (state.timer) clearTimeout(state.timer);
			if (state.controller) state.controller.abort();
		}
		sessions.clear();
	});
}

export const inject = ["webServer"];
