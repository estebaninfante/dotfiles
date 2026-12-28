/**
 * dsh-local-composer-collapse — client half.
 *
 * Agrega un botón (chevron) al lado de los controles del composer. Con el
 * cuadro plegado el scrollport del borrador queda en una línea; el borrador
 * sigue ahí y el mismo botón lo vuelve a agrandar.
 *
 * El host marca la tarjeta con data-composer-card y el scrollport con
 * data-input-scroll (atributos estables, no clases hasheadas). El estado del
 * botón viaja en data-composer-collapse y el CSS :has() lo aplica a su
 * propia tarjeta, sin tocar el DOM fuera del componente.
 */
window.__ModuleLoader__.load({
	id: "dsh-local-composer-collapse",
	factory: (require) => {
		const React = require("react");
		const h = React.createElement;
		const { useEffect, useLayoutEffect, useRef, useState } = React;

		const STORAGE_KEY = "dsh.composer.collapsed";
		const CSS = [
			/* Una línea: el contenido editable tiene min-height 36px (24 de línea + pads). */
			'[data-composer-card]:has([data-composer-collapse="true"]) [data-input-scroll]{max-height:36px}',
			".cc-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;flex:none;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,#3b3e46);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#b9b9c2);font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer}",
			".cc-btn:hover{color:var(--dsw-alias-label-primary,#ececf1);background:var(--dsw-alias-interactive-bg-hover,transparent)}",
			".cc-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#6ea8fe);outline-offset:1px}",
		].join("\n");

		function leido() {
			try {
				return window.localStorage.getItem(STORAGE_KEY) === "1";
			} catch {
				return false;
			}
		}

		function guardar(collapsed) {
			try {
				window.localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
			} catch {
				/* sin storage el estado vive igual mientras la página esté abierta */
			}
		}

		function Chevron(props) {
			return h(
				"svg",
				{ width: 14, height: 14, viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" },
				h("path", {
					d: props.up ? "M2.5 7.5L6 4l3.5 3.5" : "M2.5 4.5L6 8l3.5-3.5",
					stroke: "currentColor",
					strokeWidth: 1.5,
					strokeLinecap: "round",
					strokeLinejoin: "round",
				}),
			);
		}

		function CollapseToggle() {
			const [collapsed, setCollapsed] = useState(leido);
			const buttonRef = useRef(null);
			useEffect(() => guardar(collapsed), [collapsed]);
			// Al plegar, el scrollport pasa de 14 líneas a una. Sin esto conserva el
			// scrollTop de antes (0) y queda a la vista la primera línea, no la que
			// el usuario está escribiendo. Lo llevamos al final en el mismo commit
			// del cambio de altura y de nuevo en el frame siguiente por si el
			// navegador reacomoda el scroll después.
			useLayoutEffect(() => {
				if (!collapsed) return;
				const card = buttonRef.current?.closest("[data-composer-card]");
				const scroll = card?.querySelector("[data-input-scroll]");
				if (!scroll) return;
				const toEnd = () => { scroll.scrollTop = scroll.scrollHeight; };
				toEnd();
				const raf = requestAnimationFrame(toEnd);
				return () => cancelAnimationFrame(raf);
			}, [collapsed]);
			const label = collapsed ? "Mostrar el cuadro de texto" : "Colapsar el cuadro a una línea";
			return h(
				React.Fragment,
				null,
				h("style", { "data-plugin": "dsh-local-composer-collapse" }, CSS),
				h(
					"button",
					{
						ref: buttonRef,
						type: "button",
						className: "cc-btn",
						"data-composer-collapse": collapsed ? "true" : "false",
						"aria-label": label,
						"aria-expanded": !collapsed,
						title: label,
						onMouseDown: (event) => event.preventDefault(),
						onClick: (event) => {
							event.stopPropagation();
							setCollapsed((value) => !value);
						},
					},
					h(Chevron, { up: collapsed }),
					h("span", null, collapsed ? "Mostrar" : "Colapsar"),
				),
			);
		}

		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		exports.inject = ["slots"];
		exports.apply = (ctx) => {
			ctx.slots.inject("conversation.input.left", () =>
				ctx.slots.register(
					{
						name: "conversation.input.left",
						id: "composer-collapse",
						order: 20,
						label: "Colapsar prompt",
					},
					CollapseToggle,
				),
			);
		};
		return module.exports;
	},
});
