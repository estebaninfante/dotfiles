import test from "node:test";
import assert from "node:assert/strict";
import { classifyTask, describeGate, judgeEvidence, readVerdict, verdictPath } from "../lib/review.js";

const TASK = (title, steps = []) => ({ id: "t1", title, goal: "", steps });

function evidence(overrides = {}) {
	return {
		files: [{ path: "/p/app.css", action: "modificado" }],
		commands: [],
		media: [],
		deliverables: [],
		failures: [],
		claims: [],
		...overrides,
	};
}

test("una tarea de teclado se clasifica como interacción", () => {
	assert.equal(classifyTask(TASK("Tab cambia de conversación")), "interacción");
	assert.equal(classifyTask(TASK("Arreglar el sidebar del chat")), "visual");
	assert.equal(classifyTask(TASK("Endpoint de salud responde 200")), "backend");
});

test("interacción con captura fija no alcanza", () => {
	const result = judgeEvidence(TASK("Tab alterna conversaciones"), evidence({ media: [{ path: "/tmp/a.png", mtimeMs: 200 }] }), { since: 100 });
	assert.equal(result.ok, false);
	assert.match(result.missing.join(" "), /GIF o video/);
});

test("interacción con GIF pasa", () => {
	const result = judgeEvidence(
		TASK("Tab alterna conversaciones"),
		evidence({ media: [{ path: "/tmp/a.gif", mtimeMs: 200 }], commands: [{ command: "evidencia grabar -- ./x.sh", exitCode: 0 }] }),
		{ since: 100 },
	);
	assert.equal(result.ok, true, JSON.stringify(result.missing));
});

test("una imagen de un turno anterior no cuenta", () => {
	const result = judgeEvidence(TASK("Arreglar el sidebar"), evidence({ media: [{ path: "/tmp/vieja.png", mtimeMs: 50 }] }), { since: 100 });
	assert.equal(result.ok, false);
	assert.match(result.missing.join(" "), /antes de este turno/);
});

test("backend exige un comando que termine en 0", () => {
	const files = [{ path: "/p/server.go", action: "modificado" }];
	const fail = judgeEvidence(TASK("Endpoint de salud responde 200"), evidence({ files, commands: [{ command: "npm test", exitCode: 1 }] }), { since: 100 });
	assert.equal(fail.ok, false);
	const ok = judgeEvidence(TASK("Endpoint de salud responde 200"), evidence({ files, commands: [{ command: "curl -s localhost:3000/health", exitCode: 0 }] }), { since: 100 });
	assert.equal(ok.ok, true, JSON.stringify(ok.missing));
});

test("sin trabajo registrado no hay prueba", () => {
	const result = judgeEvidence(TASK("Endpoint de salud"), evidence({ files: [], commands: [] }), { since: 100 });
	assert.equal(result.ok, false);
	assert.match(result.missing.join(" "), /ni un archivo tocado/);
});

test("el mensaje de bloqueo dice qué falta y qué hacer", () => {
	const task = TASK("Tab alterna conversaciones");
	const judgement = judgeEvidence(task, evidence({ media: [{ path: "/tmp/a.png", mtimeMs: 200 }] }), { since: 100 });
	const text = describeGate(task, judgement, null);
	assert.match(text, /revisor/);
	assert.match(text, /GIF o video/);
});

test("veredicto inexistente se lee como null", async () => {
	assert.equal(await readVerdict("no-existe-1234"), null);
});

test("un grep que falla no invalida un cierre con prueba", () => {
	const files = [{ path: "/p/server.ts", action: "modificado" }];
	const commands = [
		{ command: "grep -n TODO app.ts", exitCode: 1 },
		{ command: "npm test", exitCode: 0 },
	];
	const result = judgeEvidence(TASK("Endpoint de salud responde 200"), evidence({ files, commands }), { since: 100 });
	assert.equal(result.ok, true, JSON.stringify(result.missing));
});

test("el último comando de prueba es el que cuenta", () => {
	const files = [{ path: "/p/server.ts", action: "modificado" }];
	const commands = [
		{ command: "npm test", exitCode: 1 },
		{ command: "npm test", exitCode: 0 },
	];
	const result = judgeEvidence(TASK("Endpoint de salud responde 200"), evidence({ files, commands }), { since: 100 });
	assert.equal(result.ok, true, JSON.stringify(result.missing));
});

test("correr evidencia no vuelve visual una tarea de código", () => {
	const files = [{ path: "/p/lib/plugin.js", action: "modificado" }];
	const commands = [{ command: "evidencia grabar -- ./x.sh", exitCode: 0 }];
	assert.equal(classifyTask(TASK("Arreglar el candado del plugin"), evidence({ files, commands })), "backend");
});

test("un .mjs de prueba no vuelve visual una tarea de backend", () => {
	const files = [{ path: "/tmp/demo.mjs", action: "creado" }];
	assert.equal(classifyTask(TASK("Arreglar el candado del plugin"), evidence({ files })), "backend");
});

test("id de tarea inválido no arma ruta", () => {
	assert.throws(() => verdictPath("../../etc/passwd"), /inválido/);
});
