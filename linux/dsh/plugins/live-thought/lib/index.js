/**
 * dsh-local-live-thought — host half.
 *
 * Sigue el razonamiento en vivo de cada agente (también los subagentes) y,
 * cuando la persona activa el compañero, pide en paralelo a un modelo rápido
 * que explique qué hace, hacia dónde va y qué significan las ideas nuevas.
 * La persona puede preguntarle lo que no entienda. No se escribe en la sesión
 * observada ni se toca su turno: todo vive en memoria y se publica por HTTP.
 *
 * Rutas (loopback, servidas por webServer):
 *   GET  /thought/state?session=<id>   estado, explicaciones y preguntas
 *   POST /thought/mode                 { sessionId, enabled }
 *   POST /thought/ask                  { sessionId, text }
 */
import { buildAutomaticInput, buildQuestionInput, runCompanion } from "./companion.js";

const SESSION_ID = /^[A-Za-z0-9:._-]{8,160}$/;
const MAX_BODY = 16 * 1024;
const MAX_PENDING = 8000;
const MAX_RECENT = 6000;
const MAX_ENTRIES = 200;
const MAX_QUESTION = 1200;
const CHUNK_CHARS = 1200;
const IDLE_MS = 900;
const TIMEOUT_MS = 30000;
const DEFAULT_PROVIDER = "opencode-go";
const DEFAULT_MODEL = "deepseek-v4.1-flash";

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

function messageOf(error) {
	return String(error?.message ?? error ?? "desconocido").slice(0, 260);
}

function isNovedad(text) {
	return /^sin novedad[.!]?$/i.test(String(text ?? "").trim());
}

function cleanSource(text) {
	return String(text ?? "").trim().slice(0, 1600);
}

export function apply(ctx, config = {}) {
	const provider = String(config?.provider || DEFAULT_PROVIDER);
	const model = String(config?.model || DEFAULT_MODEL);
	const sessions = new Map();
	let entrySeq = 0;

	function ensure(sessionId) {
		let state = sessions.get(sessionId);
		if (state) return state;
		state = {
			sessionId,
			enabled: false,
			running: false,
			busy: false,
			activeKind: null,
			blocked: false,
			error: "",
			entries: [],
			seq: 0,
			pending: "",
			recent: "",
			timer: null,
			controller: null,
			queue: [],
		};
		sessions.set(sessionId, state);
		return state;
	}

	function snapshot(state) {
		return {
			sessionId: state.sessionId,
			enabled: state.enabled,
			running: state.running,
			busy: state.busy,
			error: state.error,
			pendingChars: state.pending.length,
			entries: state.entries.map((entry) => ({
				id: entry.id,
				at: entry.at,
				role: entry.role,
				text: entry.text,
				...(entry.source ? { source: entry.source } : {}),
				...(entry.replyTo ? { replyTo: entry.replyTo } : {}),
			})),
			model: { provider, model },
		};
	}

	function pushEntry(state, role, text, extra = {}) {
		const clean = String(text ?? "").trim();
		if (!clean) return undefined;
		const entry = {
			id: `companion-${++entrySeq}`,
			at: Date.now(),
			role,
			text: clean,
			...(extra.source ? { source: cleanSource(extra.source) } : {}),
			...(extra.replyTo ? { replyTo: extra.replyTo } : {}),
		};
		state.entries.push(entry);
		if (state.entries.length > MAX_ENTRIES) state.entries.splice(0, state.entries.length - MAX_ENTRIES);
		return entry;
	}

	function clearTimer(state) {
		if (!state.timer) return;
		clearTimeout(state.timer);
		state.timer = null;
	}

	function schedulePending(sessionId, delay) {
		const state = sessions.get(sessionId);
		if (!state || !state.enabled || state.busy || state.blocked || state.queue.length || state.timer) return;
		if (!state.pending.trim()) return;
		state.timer = setTimeout(() => {
			state.timer = null;
			flushPending(sessionId);
		}, Math.max(0, delay));
	}

	/** Pasa el próximo trozo de razonamiento a la cola del compañero. */
	function flushPending(sessionId) {
		const state = sessions.get(sessionId);
		if (!state || !state.enabled || state.busy || state.blocked || state.queue.length) return;
		if (!state.pending.trim()) return;
		const text = state.pending.slice(0, CHUNK_CHARS);
		state.pending = state.pending.slice(text.length);
		state.queue.push({ kind: "fragment", text });
		void runQueue(sessionId);
	}

	function flushNow(sessionId) {
		const state = sessions.get(sessionId);
		if (!state || !state.enabled || state.blocked) return;
		clearTimer(state);
		if (state.pending.trim() && !state.busy && !state.queue.length) flushPending(sessionId);
	}

	async function runQueue(sessionId) {
		const state = sessions.get(sessionId);
		if (!state || !state.enabled || state.busy) return;
		const job = state.queue.shift();
		if (!job) {
			schedulePending(sessionId, state.pending.length >= CHUNK_CHARS ? 0 : IDLE_MS);
			return;
		}
		state.busy = true;
		state.activeKind = job.kind;
		state.error = "";
		const controller = new AbortController();
		state.controller = controller;
		const timeout = setTimeout(() => controller.abort(new Error("tiempo agotado")), TIMEOUT_MS);
		let completed = false;
		try {
			let input;
			if (job.kind === "question") {
				input = buildQuestionInput(state.recent, state.entries, job.text);
			} else {
				const previous = [...state.entries].reverse().find((entry) => entry.role === "companion")?.text ?? "";
				input = buildAutomaticInput(previous, job.text);
			}
			const text = await runCompanion({
				ctx,
				provider,
				model,
				input,
				signal: controller.signal,
				sessionId,
				purpose: job.kind === "question" ? "thought-question" : "thought-companion",
			});
			completed = true;
			if (state.enabled && !(job.kind === "fragment" && isNovedad(text))) {
				if (job.kind === "question") pushEntry(state, "companion", text, { replyTo: job.replyTo });
				else pushEntry(state, "companion", text, { source: job.text });
			}
			state.blocked = false;
		} catch (error) {
			if (job.kind === "fragment") state.pending = (job.text + state.pending).slice(-MAX_PENDING);
			if (state.enabled && !completed && !controller.signal.aborted) {
				state.error = messageOf(error);
				state.blocked = true;
			}
		} finally {
			clearTimeout(timeout);
			if (state.controller === controller) state.controller = null;
			state.busy = false;
			state.activeKind = null;
			if (state.enabled && !state.blocked && state.queue.length) void runQueue(sessionId);
			else if (state.enabled && !state.blocked) schedulePending(sessionId, state.pending.length >= CHUNK_CHARS ? 0 : IDLE_MS);
		}
	}

	function noteReasoning(sessionId, delta) {
		const state = ensure(sessionId);
		const text = String(delta ?? "");
		if (!text) return;
		state.running = true;
		state.recent = (state.recent + text).slice(-MAX_RECENT);
		state.pending = (state.pending + text).slice(-MAX_PENDING);
		if (!state.enabled) return;
		state.blocked = false;
		state.error = "";
		if (state.busy) return;
		if (state.pending.length >= CHUNK_CHARS) {
			clearTimer(state);
			flushPending(sessionId);
		} else {
			clearTimer(state);
			schedulePending(sessionId, IDLE_MS);
		}
	}

	function setEnabled(sessionId, enabled) {
		const state = ensure(sessionId);
		const on = Boolean(enabled);
		state.enabled = on;
		state.error = "";
		state.blocked = false;
		if (on) {
			if (state.pending.trim()) schedulePending(sessionId, 0);
			return state;
		}
		clearTimer(state);
		const queued = state.queue.filter((job) => job.kind === "fragment").map((job) => job.text).join("");
		state.queue.length = 0;
		if (queued) state.pending = (queued + state.pending).slice(-MAX_PENDING);
		if (state.controller) state.controller.abort();
		return state;
	}

	function ask(sessionId, rawText) {
		const state = ensure(sessionId);
		const text = String(rawText ?? "").trim().slice(0, MAX_QUESTION);
		if (!text) return { error: "empty-question", status: 400, message: "Escribí una pregunta." };
		if (!state.enabled) return { error: "inactive", status: 409, message: "El compañero todavía no está siguiendo esta conversación." };
		const questionEntry = pushEntry(state, "user", text);
		state.blocked = false;
		state.error = "";
		const job = { kind: "question", text, replyTo: questionEntry?.id };
		const beforeFragment = state.queue.findIndex((item) => item.kind === "fragment");
		if (beforeFragment >= 0) state.queue.splice(beforeFragment, 0, job);
		else state.queue.push(job);
		// La pregunta manda: si estaba explicando un fragmento, lo soltamos y
		// queda pendiente para después; así la respuesta no espera dos llamadas.
		if (state.busy && state.activeKind === "fragment" && state.controller) state.controller.abort();
		void runQueue(sessionId);
		return { state };
	}

	ctx.on("agent/assistant-stream", ({ agent, frame }) => {
		const session = agent?.session;
		if (!session) return;
		const state = ensure(session.id);
		if (frame.type === "start") {
			state.running = true;
			return;
		}
		if (frame.type === "end") {
			state.running = false;
			flushNow(session.id);
			return;
		}
		if (frame.type !== "chunk") return;
		const chunk = frame.chunk;
		if (chunk.type === "reasoning-delta") {
			noteReasoning(session.id, chunk.text);
			return;
		}
		if (chunk.type === "text-delta" || (chunk.type === "block-end" && chunk.block?.type === "reasoning")) {
			state.running = false;
			flushNow(session.id);
			return;
		}
		if (chunk.type === "finish") {
			state.running = false;
			flushNow(session.id);
		}
	});

	ctx.on("session/event", (session, event) => {
		if (event.type !== "assistant/message" && event.type !== "assistant/attempt" && event.type !== "turn/end") return;
		const state = sessions.get(session.id);
		if (!state) return;
		state.running = false;
		flushNow(session.id);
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
			sendJson(res, 200, snapshot(setEnabled(sessionId, body?.enabled === true)));
		},
	});

	registerRoute("/thought/ask", {
		POST: async (req, res) => {
			const body = await readJsonBody(req);
			const sessionId = String(body?.sessionId ?? "").trim();
			if (!SESSION_ID.test(sessionId)) return sendJson(res, 400, { error: "missing-session" });
			const result = ask(sessionId, body?.text);
			if (result.error) return sendJson(res, result.status, { error: result.error, message: result.message });
			sendJson(res, 200, snapshot(result.state));
		},
	});

	ctx.effect(() => () => {
		for (const state of sessions.values()) {
			clearTimer(state);
			if (state.controller) state.controller.abort();
			state.queue.length = 0;
		}
		sessions.clear();
	});
}

export const inject = ["webServer"];
