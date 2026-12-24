/**
 * Llamada al modelo compañero: uno rápido, con esfuerzo de razonamiento bajo,
 * que lee el pensamiento del agente y lo explica o contesta preguntas sobre él.
 * Sólo usa el servicio `llm` del host; no importa paquetes del harness.
 */
export const SYSTEM_PROMPT = [
	"Sos el compañero de lectura de un agente de IA que trabaja. Mientras el agente piensa, vos le explicás a una persona ocupada qué está haciendo, hacia dónde va y por qué, y le enseñás lo que haga falta para que pueda seguir el hilo.",
	"Escribí en español, en presente, con frases cortas y claras. No repitas lo ya explicado.",
	"Cuando aparece un término o una idea que la persona quizá no conozca, explicalo en una frase sencilla y conectalo con lo que el agente está haciendo.",
	"Decí qué hace, qué está decidiendo y, si se entiende, hacia dónde va. No inventes: si el fragmento no permite saber algo, no lo afirmes.",
	"Cuando la persona pregunta, contestá directo y ampliá sólo lo necesario.",
	"Sin markdown, sin viñetas, sin encabezados, sin preámbulo. Sé concreto y útil; enseñá usando el propio trabajo del agente como ejemplo.",
].join(" ");

const MAX_OUTPUT_TOKENS = 320;
const MAX_RECENT_CHARS = 4200;
const MAX_DIALOGUE_CHARS = 1800;

export function buildAutomaticInput(previous, fragment) {
	return [
		`Última explicación que diste: ${previous || "(todavía ninguna)"}`,
		"",
		"Fragmento nuevo del pensamiento del agente:",
		String(fragment ?? ""),
		"",
		"Escribí la siguiente explicación para la persona: 1 a 3 frases. Decí qué está haciendo o decidiendo, hacia dónde parece ir y explicá cualquier término o idea que no sea obvia. Si el fragmento no aporta nada nuevo, respondé exactamente: Sin novedad.",
	].join("\n");
}

export function buildQuestionInput(recent, entries, question) {
	const dialogue = entries
		.slice(-6)
		.map((entry) => `${entry.role === "user" ? "Persona" : "Compañero"}: ${entry.text}`)
		.join("\n")
		.slice(-MAX_DIALOGUE_CHARS);
	return [
		"Pensamiento reciente del agente observado:",
		String(recent ?? "").slice(-MAX_RECENT_CHARS),
		"",
		"Conversación reciente con la persona:",
		dialogue || "(sin conversación todavía)",
		"",
		`Pregunta de la persona: ${String(question ?? "")}`,
		"",
		"Respondé en español, directo, sin markdown ni preámbulo. Si conviene, usá un ejemplo de lo que el agente acaba de hacer. Explicá con claridad lo que la persona no entiende.",
	].join("\n");
}

export function cleanText(text) {
	return String(text ?? "")
		.replace(/\r/g, "")
		.replace(/^[\s>*#-]+/gm, "")
		.replace(/\n+/g, " ")
		.replace(/\s{2,}/g, " ")
		.trim()
		.slice(0, 1400);
}

/**
 * Una llamada auxiliar, sin historial del agente ni efectos sobre su turno.
 * @returns el texto limpio del compañero.
 */
export async function runCompanion({ ctx, provider, model, input, signal, sessionId, purpose = "thought-companion" }) {
	const llm = typeof ctx.get === "function" ? ctx.get("llm") : ctx.llm;
	if (!llm || typeof llm.prepareCall !== "function") throw new Error("el harness no expone el servicio de modelos");
	const prepared = await llm.prepareCall(
		{ provider, model, maxTokens: MAX_OUTPUT_TOKENS, temperature: 0.3 },
		signal,
		(controls, info) => {
			const efforts = info?.reasoning?.efforts ?? [];
			const low = efforts.find((effort) => effort?.id === "low") ?? efforts.find((effort) => effort?.id === "minimal");
			return low ? { ...controls, reasoningEffort: low.id } : controls;
		},
	);
	const message = {
		id: `companion-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
		role: "user",
		content: [{ type: "text", text: input }],
		source: { kind: "user" },
	};
	const options = {
		...prepared.config,
		messages: [message],
		system: SYSTEM_PROMPT,
		...(sessionId ? { sessionId } : {}),
		purpose,
		signal,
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
	const text = cleanText(out);
	if (!text) throw new Error("el compañero no devolvió texto");
	return text;
}
