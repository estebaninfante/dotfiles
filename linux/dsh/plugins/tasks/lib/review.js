/**
 * Candado de evidencia al cerrar una tarea.
 *
 * Qué se exige no lo decide el agente que trabajó: sale del log (archivos,
 * comandos, tests, imágenes y videos) y del tipo de trabajo que declara la
 * propia tarea. Lo que el log no puede medir —si el video prueba de verdad ESE
 * cambio y no el de otra tarea— lo responde un agente revisor aparte, que deja
 * su veredicto en disco y task_review lee.
 *
 * Regla: una tarea de interacción se prueba con movimiento (GIF o video); una
 * de UI con una captura real; una de backend con un comando que termina en 0.
 */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** Veredictos del revisor: un archivo por tarea, fuera del proyecto. */
const VERDICT_DIR = join(process.env.DSH_HOME ?? join(homedir(), ".dsh"), "storages", "evidence-review");

// Se pide interacción cuando la tarea es sobre un gesto o una tecla.
const INTERACTION =
	/\b(tabs?|tecla[s]?|atajo[s]?|shortcuts?|click|clics?|arrastr\w*|drag\w*|scroll\w*|hover|tocar|tap|presion\w*|toggle|altern\w*|swipe|gestos?|gestures?|teclado|keyboard|hotkeys?|desliza\w*|doble\s+clic|pulsar)\b/i;

// Pantalla, estilo, componente: se pide una captura real.
const VISUAL =
	/\b(ui|pantalla[s]?|screen|dise\w+|css|bot[óo]n\w*|men[úu]\w*|sidebar\w*|layout|colou?r\w*|tipograf\w*|fuente[s]?|componente[s]?|app|ventana[s]?|modal\w*|panel\w*|tema|estilos?|interfaz|frontend|iconos?|visual|render\w*|header|encabezado|footer|tarjeta[s]?|cards?|lista[s]?|tabla[s]?|grilla|grid|barra[s]?|carrusel|transici\w+|animaci\w+|sombra[s]?|borde[s]?|logo|banner|hero|landing|formulario[s]?|input[s]?|dropdown|tooltip|popover|di[áa]logo[s]?|toast|notificaci\w*)\b/i;

// Archivos de interfaz: si la tarea solo tocó estos, el trabajo se ve en pantalla.
// `.js`/`.mjs`/`.cjs` quedan afuera a propósito: son código suelto, no UI.
const UI_FILE = /\.(?:tsx|jsx|vue|svelte|css|scss|sass|less|html|astro|mdx|svg)$/i;
const MOTION = /\.(?:gif|mp4|webm|mov|mkv|avi)$/i;
const UI_RUN = /\b(?:npm|pnpm|yarn|bun)\s+run\s+(?:dev|start|preview|serve)\b|\bvite\b|\bnext\s+dev\b|\bplaywright\b|\bpuppeteer\b/i;
// Un comando que prueba algo: corre el código, los tests o la API y termina en 0.
const PROOF =
	/\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|tests|check|lint|typecheck|build|e2e|verify|start)\b|\b(?:pytest|vitest|jest|tsc|svelte-check|vue-tsc|go\s+(?:test|build)|cargo\s+(?:test|build|run)|node\s+(?:--test|-e|--input-type)|deno\s+(?:test|run)|bun\s+test|make\s+(?:test|check))\b|\b(?:curl|http|httpie|wget|psql|sqlite3|redis-cli|ffprobe|mediainfo|impeccable)\b/i;
// Comandos que no prueban nada: solo listan o navegan. Se leen para no confundir
// una exploración que falla con una prueba que falló.
const INSPECT = /^\s*(?:ls|cd|pwd|find|rg|grep|cat|head|tail|wc|file|stat|du|df|which|type|echo|git\s+(?:status|log|diff|show))\b/i;

const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{5,119}$/;

function text(task) {
	return [task?.title, task?.goal, ...(Array.isArray(task?.steps) ? task.steps : [])].join(" ");
}

/**
 * Qué se le puede exigir a la prueba de esta tarea.
 *
 * @returns "interacción" | "visual" | "backend"
 */
export function classifyTask(task, evidence = {}) {
	const body = text(task);
	if (INTERACTION.test(body)) return "interacción";
	const files = Array.isArray(evidence.files) ? evidence.files : [];
	const commands = Array.isArray(evidence.commands) ? evidence.commands : [];
	const media = Array.isArray(evidence.media) ? evidence.media : [];
	// Solo se tocaron archivos de interfaz: el trabajo se ve en pantalla.
	const uiOnly = files.length > 0 && files.every((file) => UI_FILE.test(String(file.path ?? "")));
	if (VISUAL.test(body) || uiOnly || commands.some((item) => UI_RUN.test(String(item.command ?? ""))) || media.length > 0) return "visual";
	return "backend";
}

/**
 * Veredicto sobre el log del turno: la prueba tiene que existir, ser de esta
 * tarea y alcanzar para el tipo de trabajo.
 *
 * `since` es el arranque del turno: una imagen anterior es reciclada, no prueba
 * de este trabajo.
 *
 * @returns {{ ok: boolean, kind: string, missing: string[] }}
 */
export function judgeEvidence(task, evidence = {}, options = {}) {
	const since = Number(options.since ?? 0);
	const all = Array.isArray(evidence.media) ? evidence.media : [];
	const stale = since > 0 ? all.filter((item) => Number(item?.mtimeMs ?? 0) > 0 && Number(item.mtimeMs) < since) : [];
	// Solo cuenta lo que se produjo en este turno.
	const media = since > 0 ? all.filter((item) => !stale.includes(item)) : all;
	const kind = classifyTask(task, evidence);
	const commands = Array.isArray(evidence.commands) ? evidence.commands : [];
	const files = Array.isArray(evidence.files) ? evidence.files : [];
	const missing = [];

	if (kind === "interacción") {
		if (!media.some((item) => MOTION.test(String(item.path ?? ""))))
			missing.push("un GIF o video que muestre la interacción de punta a punta (una captura fija no prueba que el tap cambie algo)");
	} else if (kind === "visual") {
		if (!media.length) missing.push("una captura de la pantalla real después del cambio");
	} else if (!commands.some((item) => item.exitCode === 0 && PROOF.test(String(item.command ?? "")))) {
		missing.push("la salida de un comando que pruebe el cambio (test, build, curl, node …) terminando en 0");
	}

	if (stale.length && !media.length) {
		missing.push(`la única imagen es de antes de este turno (${String(stale[0].path).split("/").pop()}): capturá o grabá de nuevo`);
	}

	if (!files.length && !commands.length) {
		missing.push("ni un archivo tocado ni un comando corrido en esta tarea");
	}

	// Lo que el cierre nombra y no existe se descuenta: nombrar no es probar.
	for (const claim of Array.isArray(evidence.claims) ? evidence.claims : []) {
		if (claim?.verified === false && !missing.some((item) => item.includes("nombra")))
			missing.push(`rutas que el cierre nombra y no aparecen en el log (${String(claim.claim).slice(0, 120)})`);
	}

	// El último comando de prueba manda: si ese falló, el cierre no es ok. Un
	// comando exploratorio que falla (`grep` sin resultados) no invalida nada.
	const proofRuns = commands.filter((item) => PROOF.test(String(item.command ?? "")));
	const lastProof = proofRuns[proofRuns.length - 1];
	if (lastProof && lastProof.exitCode !== 0)
		missing.push(`el último comando de prueba terminó en ${lastProof.exitCode}: ${String(lastProof.command ?? "").slice(0, 160)}`);

	return { ok: missing.length === 0, kind, missing: missing.slice(0, 4) };
}

/** Ruta del veredicto del revisor para una tarea. */
export function verdictPath(taskId) {
	const id = String(taskId ?? "");
	if (!TASK_ID.test(id)) throw new Error(`id de tarea inválido para el veredicto: ${id}`);
	return join(VERDICT_DIR, `${id}.json`);
}

/**
 * Veredicto del agente revisor, si existe y es de este turno.
 *
 * @returns {Promise<{ verdict: string, why: string, produce: string, at: number } | null>}
 */
export async function readVerdict(taskId, since = 0) {
	let raw;
	try {
		raw = await readFile(verdictPath(taskId), "utf8");
	} catch {
		return null;
	}
	let parsed;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	const verdict = String(parsed?.verdict ?? "").toLowerCase();
	if (verdict !== "ok" && verdict !== "insufficient") return null;
	const at = Date.parse(parsed?.at ?? "");
	const when = Number.isFinite(at) ? at : 0;
	return {
		verdict,
		why: String(parsed?.why ?? "").slice(0, 400),
		produce: String(parsed?.produce ?? "").slice(0, 400),
		at: when,
		stale: when < since,
	};
}

/** Mensaje de bloqueo: qué falta, qué hacer y cómo se dice en el cierre. */
export function describeGate(task, judgement, verdict, since = 0) {
	const title = String(task?.title ?? "esta tarea");
	const lines = [`La tarea «${title}» no puede cerrarse como ok todavía.`];
	if (!verdict) {
		lines.push(
			"Falta la revisión del agente revisor: llamá a `subagent` con la skill `evidence review` (en inglés), pasale el id de la tarea, la sesión y el turno, y esperá su veredicto en disco.",
		);
	} else if (verdict.stale) {
		lines.push("El veredicto del revisor es de un turno anterior: pedí una revisión nueva de ESTE turno.");
	} else if (verdict.verdict !== "ok") {
		lines.push(`El revisor independiente dice que la prueba no alcanza: ${verdict.why || "sin detalle"}.`);
		if (verdict.produce) lines.push(`Qué hay que entregar: ${verdict.produce}`);
	}
	for (const item of judgement?.missing ?? []) lines.push(`- Falta: ${item}.`);
	if (judgement?.kind === "interacción")
		lines.push("Esta tarea es de interacción: grabá la secuencia con `evidencia grabar -- <comando>` y entregá el GIF/video.");
	else if (judgement?.kind === "visual") lines.push("Esta tarea se ve en pantalla: capturá la app real con `evidencia` o `agent-seat screenshot`.");
	else lines.push("Esta tarea es de backend: corré el test/comando que lo prueba y dejá la salida con su exit code.");
	lines.push("Si no podés producir la prueba, cerrá la tarea como `parcial` explicando qué falta.");
	return lines.join("\n");
}
