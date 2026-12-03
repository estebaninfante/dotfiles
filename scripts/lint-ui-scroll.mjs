#!/usr/bin/env node
/**
 * lint-ui-scroll — prohíbe las barras de scroll horizontales en la UI:
 *   - `overflow-x: auto|scroll`;
 *   - el atajo `overflow: auto|scroll` (sin eje: crea barra horizontal).
 * El contenido se acomoda (flex-wrap) o se pagina. El scroll vertical se
 * declara con `overflow-y` y queda a cargo del navegador.
 * Falla con archivo:línea.
 *
 * Uso: node ~/dotfiles/scripts/lint-ui-scroll.mjs [dir...]
 */
import { readdir, readFile, stat } from "node:fs/promises";
import { join, extname, relative } from "node:path";

const EXTS = new Set([".html", ".htm", ".css", ".js", ".mjs", ".jsx", ".ts", ".tsx", ".vue", ".svelte", ".astro"]);
const SKIP = new Set(["node_modules", ".venv", "venv", "dist", "build", ".git", ".next", ".cache", "cache", "__pycache__"]);
const RULES = [
	{ pattern: /\boverflow-x\s*:\s*(auto|scroll)\b/, message: "barra de scroll horizontal prohibida (overflow-x: auto|scroll); acomodá con flex-wrap o paginá" },
	{ pattern: /\boverflow\s*:\s*(auto|scroll)\b/, message: "barra de scroll horizontal sin eje (overflow: auto|scroll); usá overflow-y para el vertical" },
];

async function collect(dir, out) {
	for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
		if (entry.name.startsWith(".")) continue;
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (SKIP.has(entry.name)) continue;
			await collect(path, out);
		} else if (EXTS.has(extname(entry.name))) {
			out.push(path);
		}
	}
	return out;
}

const targets = process.argv.slice(2);
if (targets.length === 0) targets.push(process.cwd());

const files = [];
for (const target of targets) {
	const info = await stat(target).catch(() => null);
	if (!info) {
		console.error(`lint-ui-scroll: no existe ${target}`);
		process.exit(2);
	}
	if (info.isDirectory()) await collect(target, files);
	else if (EXTS.has(extname(target))) files.push(target);
}

let problems = 0;
for (const file of files) {
	const lines = (await readFile(file, "utf8")).split("\n");
	lines.forEach((line, index) => {
		for (const rule of RULES) {
			if (!rule.pattern.test(line)) continue;
			problems += 1;
			console.error(`${relative(process.cwd(), file)}:${index + 1}: ${rule.message}`);
		}
	});
}

if (problems > 0) {
	console.error(`\nlint-ui-scroll: ${problems} problema(s) en ${files.length} archivo(s).`);
	process.exit(1);
}
console.log(`lint-ui-scroll: sin barras de scroll horizontales en ${files.length} archivo(s)`);
