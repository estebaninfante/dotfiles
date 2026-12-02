/**
 * dsh-local-tasks — host half.
 *
 * Tareas por proyecto (carpeta) y evidencia real de cada conversación tomada del
 * log de la sesión (`ctx.sessionQuery`), no de lo que el agente dice.
 *
 * La tarea la nombra el agente con `task_plan`: un título elegido por él que
 * describe el trabajo. El mensaje del usuario nunca es título. Un turno de
 * continuación ("continue", "dale") no crea tarea: suma su evidencia a la
 * tarea abierta. Las rutas HTTP viven en routes.js.
 */
import { rootSession, textOfMessage } from "./events.js";
import { summarizeEvidence } from "./evidence.js";
import { enrichMedia } from "./media.js";
import { isContinuation, planTasks } from "./plan.js";
import { describeGate, judgeEvidence, readVerdict } from "./review.js";
import { registerRoutes } from "./routes.js";
import { addTurn, adoptTurn, bumpEvidenceStat, createTask, findOpenTask, findSessionTasks, findTurnTasks, getTask, listTasks, mergeTasks, taskTurns, updateTask } from "./store.js";

export const inject = ["webServer", "sessionQuery", "systemPrompt", "tools"];

const TASK_PLAN_DESCRIPTION =
	"Nombrá la tarea de este pedido antes de trabajar. Una tarea por pedido: el título dice qué pidió el usuario (3 a 8 palabras, en su idioma) y los pasos van en `steps`.";

const TASK_PLAN_PARAMETERS = {
	type: "object",
	additionalProperties: false,
	properties: {
		title: { type: "string", description: "Título de la tarea: lo que pidió el usuario, no el primer paso (3 a 8 palabras)." },
		detail: { type: "string", description: "Qué tiene que quedar hecho, en una línea (opcional)." },
		steps: {
			type: "array",
			description: "Pasos para cumplir la tarea, en orden. Son pasos de la tarea, no tareas aparte.",
			items: {
				type: "object",
				additionalProperties: false,
				properties: {
					title: { type: "string", description: "Qué se hace en este paso." },
				},
				required: ["title"],
			},
		},
	},
	required: ["title"],
};

export function apply(ctx) {
	// Estado en vivo de los pedidos: turno actual, cierre, nombrado y registro.
	const live = {
		currentTurn: new Map(),
		turnEnds: new Map(),
		running: new Set(),
		planned: new Map(),
		denials: new Map(),
		inflight: new Map(),
		requestText: new Map(),
		continuation: new Map(),
		gateAttempts: new Map(),
	};
	registerRoutes(ctx, live);

	/** Primer instante del turno en el log: un veredicto anterior no vale. */
	function turnStartOf(events, turn) {
		let start = 0;
		for (const event of Array.isArray(events) ? events : []) {
			if (Number(event?.data?.turn) !== turn) continue;
			const time = Number(event?.time ?? 0);
			if (time > 0 && (start === 0 || time < start)) start = time;
		}
		return start;
	}

	/** Evidencia de una tarea: solo los turnos que le pertenecen. */
	async function evidenceOf(session, task, turn) {
		const turns = [...new Set([...taskTurns(task), turn].filter((value) => Number.isSafeInteger(value) && value > 0))];
		const snapshot = await ctx.sessionQuery.readSession(session.id).catch(() => null);
		const events = snapshot?.events ?? [];
		const evidence = await enrichMedia(summarizeEvidence(events, { cwd: session.header?.cwd ?? null, turns }));
		return { evidence, events, turnStart: turnStartOf(events, turn) };
	}

	/**
	 * Arregla tareas viejas al arrancar: una tarea que nació de un "continue" se
	 * une a la que venía trabajando, y un turno que el usuario detuvo queda
	 * cancelado en vez de abierto para siempre.
	 */
	async function reconcile() {
		// Una tarea por pedido: las tareas sueltas del mismo turno se juntan en una
		// y sus títulos pasan a ser pasos. Manda la que nombró el pedido: la primera
		// que no repite el título de otra tarea de la sesión (las viejas copiaban
		// pendientes de turnos anteriores y esas no nombran este pedido).
		const all = (await listTasks(undefined)).filter((item) => item.sessionId);
		const titleCount = new Map();
		for (const task of all) {
			const key = `${task.sessionId}:${String(task.title ?? "").trim().toLowerCase()}`;
			titleCount.set(key, (titleCount.get(key) ?? 0) + 1);
		}
		const byTurn = new Map();
		for (const task of all) {
			const turns = taskTurns(task);
			if (turns.length !== 1) continue;
			const key = `${task.sessionId}:${turns[0]}`;
			const list = byTurn.get(key) ?? [];
			list.push(task);
			byTurn.set(key, list);
		}
		for (const list of byTurn.values()) {
			if (list.length < 2) continue;
			const ordered = list.slice().sort((a, b) => {
				const repeatedA = (titleCount.get(`${a.sessionId}:${String(a.title ?? "").trim().toLowerCase()}`) ?? 1) > 1;
				const repeatedB = (titleCount.get(`${b.sessionId}:${String(b.title ?? "").trim().toLowerCase()}`) ?? 1) > 1;
				if (repeatedA !== repeatedB) return repeatedA ? 1 : -1;
				return (a.createdAt ?? 0) - (b.createdAt ?? 0);
			});
			const first = ordered[0];
			const steps = (first.steps ?? []).filter((step) => step && step !== first.title);
			for (const extra of ordered.slice(1)) {
				const title = String(extra.title ?? "").trim();
				if (title && title !== first.title && !steps.includes(title)) steps.push(title);
				const merged = await mergeTasks(first.id, extra.id);
				if (merged) first.turns = taskTurns(merged);
			}
			await updateTask(first.id, { steps }).catch(() => null);
			first.steps = steps;
		}
		const tasks = (await listTasks(undefined)).filter((task) => task.sessionId);
		const bySession = new Map();
		for (const task of tasks) {
			const list = bySession.get(task.sessionId) ?? [];
			list.push(task);
			bySession.set(task.sessionId, list);
		}
		for (const list of bySession.values()) {
			const sorted = list.slice().sort((a, b) => (taskTurns(a)[0] ?? 0) - (taskTurns(b)[0] ?? 0));
			const kept = [];
			for (const task of sorted) {
				const turns = taskTurns(task);
				const prev = kept[kept.length - 1];
				const prevTurns = prev ? taskTurns(prev) : [];
				const adjacent = Boolean(prev) && turns.length === 1 && prevTurns.length > 0 && turns[0] === prevTurns[prevTurns.length - 1] + 1;
				if (adjacent && isContinuation(task.title)) {
					const merged = await mergeTasks(prev.id, task.id);
					if (merged) {
						prev.turns = taskTurns(merged);
						continue;
					}
				}
				kept.push(task);
			}
		}
		for (const task of await listTasks(undefined)) {
			if (task.state !== "abierta" || !task.sessionId) continue;
			const turns = taskTurns(task);
			const last = turns[turns.length - 1] ?? 0;
			let stopped = task.closeReason === "interrupted" || task.closeReason === "aborted";
			if (!stopped && last) {
				// El turno que el usuario detuvo quedó en el log: la tarea se cancela.
				// El turno más nuevo no se toca: puede estar corriendo ahora mismo.
				const snapshot = await ctx.sessionQuery.readSession(task.sessionId).catch(() => null);
				let latest = 0;
				for (const event of snapshot?.events ?? []) {
					const turn = Number(event.data?.turn);
					if (Number.isSafeInteger(turn) && turn > latest) latest = turn;
				}
				if (last !== latest) {
					for (const event of snapshot?.events ?? []) {
						if (event.type !== "turn/end" || Number(event.data?.turn) !== last) continue;
						const kind = String(event.data?.reason?.kind ?? "");
						if (kind === "interrupted" || kind === "aborted") stopped = true;
					}
				}
			}
			if (stopped) await updateTask(task.id, { state: "cancelada" });
		}
	}
	reconcile().catch(() => undefined);

	ctx.effect(
		() =>
			ctx.tools.register({
				name: "task_plan",
				description: `${TASK_PLAN_DESCRIPTION} Una tarea por pedido: lo que pidió el usuario. Lo que hay que hacer para cumplirla va en "steps", no como tareas aparte.`,
				parameters: TASK_PLAN_PARAMETERS,
				output: {
					schema: {
						type: "object",
						additionalProperties: false,
						properties: {
							tasks: {
								type: "array",
								items: {
									type: "object",
									additionalProperties: false,
									properties: { id: { type: "string" }, title: { type: "string" } },
									required: ["id", "title"],
								},
							},
							pending: {
								type: "array",
								items: {
									type: "object",
									additionalProperties: false,
									properties: { title: { type: "string" }, turn: { type: "number" }, outcome: { type: "string" }, state: { type: "string" } },
									required: ["title", "turn", "state"],
								},
							},
						},
						required: ["tasks", "pending"],
					},
					render: (_args, value) => {
						const name = value.tasks[0]?.title ?? "(sin nombrar)";
						const pending = value.pending.map((task) => `${task.title} (turno ${task.turn}${task.outcome ? `, ${task.outcome}` : ""})`).join(" · ");
						return [{ type: "text", text: `Tarea del pedido: ${name}${pending ? `\nPendientes de turnos anteriores: ${pending}` : ""}` }];
					},
				},
				async execute(args, exec) {
					const session = exec.agent?.session;
					if (!session?.header?.cwd) return { tasks: [], pending: [] };
					const sessionId = session.id;
					const turn = live.currentTurn.get(sessionId) ?? 1;
					const plan = planTasks(args);
					// Sin título no hay tarea y el turno sigue sin nombre: se falla fuerte
					// para que el agente lo note. El proveedor no siempre exige `required`.
					if (!plan.length) {
						throw new Error(
							"task_plan necesita `title`: un título corto (3 a 8 palabras) que diga qué pidió el usuario. Los pasos van en `steps`.",
						);
					}
					const item = plan[0];
					// Un pedido = una tarea. Si el turno ya tenía tareas (planes viejos con
					// varias entradas), la primera las absorbe y los títulos pasan a pasos.
					const existing = await findTurnTasks(sessionId, turn);
					const steps = [...item.steps];
					for (const extra of existing.slice(1)) {
						if (extra.title && !steps.includes(extra.title)) steps.push(extra.title);
						await mergeTasks(existing[0].id, extra.id).catch(() => null);
					}
					const task = existing[0]
						? await updateTask(existing[0].id, { title: item.title, goal: item.detail, steps })
						: await createTask({ workspace: session.header.cwd, title: item.title, goal: item.detail, steps, sessionId, turn, origin: "auto" });
					live.planned.set(sessionId, turn);
					const pending = (await findSessionTasks(sessionId))
						.filter((task) => !taskTurns(task).includes(turn) && (task.state === "abierta" || task.outcome === "falló" || task.outcome === "parcial" || task.outcome === "abierta"))
						.map((task) => ({ title: task.title, turn: task.turn ?? 0, outcome: task.outcome ?? "", state: task.state }));
					return { tasks: [{ id: task.id, title: task.title }], pending };
				},
			}),
		"tasks: nombrar el pedido",
	);

	ctx.effect(
		() =>
			ctx.tools.register({
				name: "task_review",
				description:
					"Revisá las tareas de esta conversación al final del turno: marcá en cuáles terminaste (ok), en cuáles fallaste (falló), cuáles quedaron parciales y cuáles siguen abiertas, con una línea de qué pasó. Un `ok` exige prueba en el log del turno y el veredicto del agente revisor; si falta, la llamada devuelve error. Después contale al usuario las que quedaron abiertas o fallaron.",
				parameters: {
					type: "object",
					additionalProperties: false,
					properties: {
						items: {
							type: "array",
							description: "Una entrada por tarea de esta conversación. Las que no marques quedan sin revisar.",
							items: {
								type: "object",
								additionalProperties: false,
								properties: {
									id: { type: "string", description: "id que devolvió task_plan." },
									outcome: { type: "string", enum: ["ok", "parcial", "falló", "abierta", "cancelada"] },
									note: { type: "string", description: "Qué pasó con esta tarea, en una línea." },
								},
								required: ["id", "outcome"],
							},
						},
					},
					required: ["items"],
				},
				output: {
					schema: {
						type: "object",
						additionalProperties: false,
						properties: {
							tasks: {
								type: "array",
								items: {
									type: "object",
									additionalProperties: false,
									properties: {
										id: { type: "string" },
										title: { type: "string" },
										turn: { type: "number" },
										state: { type: "string" },
										outcome: { type: "string" },
										note: { type: "string" },
									},
									required: ["id", "title", "turn", "state", "outcome", "note"],
								},
							},
							open: { type: "number" },
							failed: { type: "number" },
						},
						required: ["tasks", "open", "failed"],
					},
					render: (_args, value) => {
						const ok = value.tasks.filter((task) => task.outcome === "ok").length;
						const pending = value.tasks.filter((task) => task.state !== "resuelta" && task.outcome !== "ok").map((task) => `${task.title} (${task.outcome || "sin revisar"})`);
						return [
							{
								type: "text",
								text: `Revisión del turno: ${ok} ok · ${value.failed} fallaron · ${value.open} abiertas${pending.length ? `\nPendientes: ${pending.join(" · ")}` : ""}`,
							},
						];
					},
				},
				async execute(args, exec) {
					const session = exec.agent?.session;
					if (!session) return { tasks: [], open: 0, failed: 0 };
					const items = Array.isArray(args?.items) ? args.items : [];
					const turn = live.currentTurn.get(session.id) ?? 0;
					for (const item of items) {
						if (typeof item?.id !== "string") continue;
						// Un "ok" no se acepta por palabra del agente: se mide contra el log.
						if (item.outcome !== "ok") continue;
						const task = await getTask(item.id).catch(() => null);
						if (!task) continue;
						const { evidence, turnStart } = await evidenceOf(session, task, turn);
						const judgement = judgeEvidence(task, evidence, { since: turnStart });
						const verdict = await readVerdict(task.id, turnStart).catch(() => null);
						const fresh = verdict && !verdict.stale ? verdict : null;
						const problems = [...judgement.missing];
						if (!fresh) problems.unshift(verdict ? "el veredicto del revisor es de un turno anterior: pedí la revisión de ESTE turno" : "falta la revisión del agente revisor (`evidence review`) para esta tarea");
						else if (fresh.verdict !== "ok") problems.unshift(`el revisor dice que la prueba no alcanza: ${fresh.why || "sin detalle"}`);
						if (!problems.length) {
							await bumpEvidenceStat("reviewed").catch(() => null);
							continue;
						}
						const key = `${session.id}:${turn}:${task.id}`;
						// Un intento: se corrige y se vuelve. Dos: la tarea queda parcial
						// con la nota de qué faltó, para no trabar la sesión.
						const attempt = (live.gateAttempts.get(key) ?? 0) + 1;
						live.gateAttempts.set(key, attempt);
						await bumpEvidenceStat("blocked").catch(() => null);
						// Primera vez: el turno no cierra y el agente va a producir la prueba.
						if (attempt < 2) throw new Error(`${describeGate(task, judgement, fresh, turnStart)}\n\nCuando tengas la prueba, volvé a llamar a \`task_review\`.`);
						// Segunda vez sin prueba: se degrada, no se traba la sesión.
						item.outcome = "parcial";
						item.note = `sin prueba verificable: ${problems[0]}`.slice(0, 400);
						await bumpEvidenceStat("degraded").catch(() => null);
					}
					for (const item of items) {
						if (typeof item?.id !== "string") continue;
						await updateTask(item.id, { outcome: item.outcome, note: item.note }).catch(() => null);
					}
					const shaped = (await findSessionTasks(session.id)).map((task) => ({
						id: task.id,
						title: task.title,
						turn: task.turn ?? 0,
						state: task.state,
						outcome: task.outcome ?? "",
						note: task.note ?? "",
					}));
					const open = shaped.filter((task) => task.state !== "resuelta" && task.state !== "cancelada" && (task.outcome === "" || task.outcome === "abierta" || task.outcome === "parcial")).length;
					const failed = shaped.filter((task) => task.outcome === "falló").length;
					return { tasks: shaped, open, failed };
				},
			}),
		"tasks: revisar al cerrar",
	);

	// La tarea existe porque el agente la nombró. Un mensaje de continuación no
	// crea tarea nueva: su evidencia suma a la tarea abierta de la conversación.
	// El título nunca es el mensaje del usuario.
	async function registerRequest(session) {
		const sessionId = session.id;
		const turn = live.currentTurn.get(sessionId);
		const request = live.requestText.get(sessionId) ?? "";
		if (!turn || !request) return;
		if ((await findTurnTasks(sessionId, turn)).length) return;
		if (isContinuation(request)) {
			live.continuation.set(sessionId, turn);
			const open = await findOpenTask(sessionId);
			if (open) await addTurn(open.id, turn);
			return;
		}
		live.continuation.delete(sessionId);
		// Tarea creada desde la UI que todavía no sabe de qué turno salió.
		if (await adoptTurn(sessionId, turn)) return;
		// Pedido nuevo: la tarea la nombra el agente con task_plan. Mientras tanto
		// no se inventa título con el mensaje del usuario.
	}
	function scheduleRegister(session) {
		const sessionId = session.id;
		if (live.inflight.has(sessionId)) return;
		const job = registerRequest(session).catch(() => undefined);
		live.inflight.set(sessionId, job);
		job.finally(() => {
			live.inflight.delete(sessionId);
			live.requestText.delete(sessionId);
		});
	}
	ctx.on("session/event", (session, event) => {
		if (!rootSession(session)) return;
		if (event.type === "turn/start") {
			const turn = Number(event.data?.turn ?? 0);
			if (!Number.isSafeInteger(turn) || turn <= 0) return;
			live.currentTurn.set(session.id, turn);
			live.running.add(session.id);
			live.denials.delete(session.id);
			live.continuation.delete(session.id);
			if (live.requestText.has(session.id)) scheduleRegister(session);
			return;
		}
		if (event.type === "turn/end") {
			const turn = Number(event.data?.turn ?? 0);
			const reason = String(event.data?.reason?.kind ?? "?");
			live.running.delete(session.id);
			if (Number.isSafeInteger(turn) && turn > 0) {
				live.turnEnds.set(session.id, { turn, reason });
				// El usuario detuvo el turno: la tarea queda cancelada, no "abierta".
				const cancelled = reason === "interrupted" || reason === "aborted";
				findTurnTasks(session.id, turn)
					.then((tasks) =>
						Promise.all(
							tasks.map(async (task) => {
								const patch = { closeReason: reason, closedAt: Date.now(), ...(cancelled ? { state: "cancelada" } : {}) };
								if (!task.outcome && !cancelled) {
									// Cierre automático: vale como ok solo si la prueba está en el log.
									const probe = await evidenceOf(session, task, turn).catch(() => null);
									const judgement = probe ? judgeEvidence(task, probe.evidence, { since: probe.turnStart }) : { ok: false, missing: ["no se pudo leer la evidencia del turno"] };
									const verdict = probe ? await readVerdict(task.id, probe.turnStart).catch(() => null) : null;
									const passed = judgement.ok && Boolean(verdict) && !verdict.stale && verdict.verdict === "ok";
									await bumpEvidenceStat(passed ? "reviewed" : "autoClosed").catch(() => null);
									patch.outcome = passed ? "ok" : "parcial";
									patch.note = String(passed ? "cierre automático con prueba en el log" : `cierre automático sin prueba: ${judgement.missing?.[0] ?? "falta la revisión del revisor"}`).slice(0, 400);
								} else if (!task.outcome) {
									patch.outcome = "cancelada";
									patch.note = "el usuario detuvo el turno";
								}
								await updateTask(task.id, patch).catch(() => null);
							}),
						),
					)
					.catch(() => undefined);
			}
			return;
		}
		if (event.type !== "user/message") return;
		if (event.data?.source?.kind !== "user") return;
		const text = textOfMessage(event.data);
		if (!text) return;
		live.requestText.set(session.id, text);
		if (live.currentTurn.has(session.id)) scheduleRegister(session);
	});
	ctx.effect(
		() =>
			ctx.tools.guard((execution) => {
				const session = execution?.agent?.session;
				if (!session || !rootSession(session)) return undefined;
				const turn = live.currentTurn.get(session.id);
				if (!turn) return undefined;
				if (live.planned.get(session.id) === turn) return undefined;
				// Un "continue" no es una tarea nueva: sigue la que ya está abierta.
				if (live.continuation.get(session.id) === turn) return undefined;
				if (execution.name === "task_plan" || execution.name === "ask_user_question") return undefined;
				const denials = live.denials.get(session.id) ?? 0;
				if (denials >= 2) return undefined;
				live.denials.set(session.id, denials + 1);
				return "Primero nombrá esta tarea: llamá a task_plan con un título para el pedido y los pasos para cumplirlo.";
			}),
		"tasks: cada pedido se nombra antes de trabajar",
	);

	ctx.effect(
		() =>
			ctx.systemPrompt.section({
				name: "local-tasks/evidence",
				order: 45,
				text: [
					"## Tareas y evidencia",
					"Una tarea no es un turno: es el trabajo. Un turno puede abrir varias tareas y una tarea puede abarcar varios turnos.",
					"Al empezar cada turno llamá a `task_plan` con UNA tarea: el título dice qué pidió el usuario (3 a 8 palabras) y `steps` son los pasos para cumplirlo. Una tarea es el pedido, no cada cosa suelta que hay que tocar: si el pedido es uno, la tarea es una y los detalles van en los pasos. El título lo elegís vos; nunca es el mensaje del usuario ni una palabra suelta como “continue”. Después trabajás; las herramientas están bloqueadas hasta que el pedido tenga nombre.",
					"Si el mensaje es una continuación (“continue”, “dale”, “seguí”), no abras tarea nueva: seguí la tarea abierta y sumá ahí su evidencia.",
					"Al terminar el trabajo, antes de tu respuesta final, llamá a `task_review` con el resultado de cada tarea de esta conversación: `ok` si la terminaste con prueba, `parcial` si quedó a medias, `falló` si no salió, `abierta` si sigue pendiente y `cancelada` si el usuario detuvo el turno, con una línea de qué pasó. Después decile al usuario qué quedó abierto o falló y qué sigue.",
					"`ok` no se cierra por palabra del agente: `task_review` mide la prueba contra el log del turno y devuelve error si falta. No es un trámite: si la compuerta rechaza, producí la prueba o cerrá como `parcial`.",
					"La prueba tiene que ser de ESTA tarea: nada de capturas de otro turno, de otra sesión o de otro agente. Un antes/después con imágenes de cosas distintas no prueba nada.",
					"- Interacción (tecla, clic, atajo, arrastre): GIF o video de la secuencia real. `evidencia grabar -- <comando>` o `evidencia iniciar/paso/cerrar`. Una foto fija no muestra que el tap cambie algo.",
					"- UI, estilos, componentes: captura de la pantalla real después del cambio, con `evidencia` o `agent-seat screenshot`.",
					"- Backend, CLI, datos: el comando que lo prueba terminando en 0 (test, build, curl, node). La salida con su exit code es la evidencia; no hace falta foto.",
					"Antes de cerrar con `ok`, llamá a `subagent` con la skill `evidence review` en inglés: pasale el id de la tarea, la sesión, el turno y qué pidió el usuario. Ese agente abre los archivos y el video, decide si prueban ESE cambio y deja el veredicto en disco; su veredicto manda sobre el tuyo.",
					"Sin prueba revisada, la tarea queda `parcial` y cuenta en la estadística de cierres sin evidencia.",
				].join("\n"),
			}),
		"tasks: instrucciones de evidencia",
	);

	ctx.logger?.info?.("tasks: tareas por proyecto y evidencia montadas");
}
