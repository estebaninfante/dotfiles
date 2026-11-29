/**
 * Prueba del plugin sin mando físico: reemplaza navigator.getGamepads() por un
 * mando falso, monta la mitad cliente y verifica los KeyboardEvent emitidos.
 *
 * Correr desde la raíz del plugin:
 *   node --test tests/gamepad.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";

class FakeKeyboardEvent {
  constructor(type, init = {}) {
    this.type = type;
    Object.assign(this, init);
    this.defaultPrevented = false;
    this.isTrusted = false;
    this.target = null;
  }

  preventDefault() {
    this.defaultPrevented = true;
  }

  stopPropagation() {}
}

let registration;
const bootstrapWindow = {
  __ModuleLoader__: {
    load(value) {
      registration = value;
    },
  },
};

globalThis.window = bootstrapWindow;
globalThis.document = { activeElement: null };
await import(new URL("../lib/client.js", import.meta.url).href);

function createHarness({ tagName = "BODY", fetch: fetchImpl } = {}) {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const pad = { connected: true, buttons, axes: [0, 0, 0, 0] };
  const events = [];
  const active = {
    tagName,
    isContentEditable: false,
    dispatchEvent(event) {
      event.target = active;
      events.push(event);
      return !event.defaultPrevented;
    },
  };

  const listeners = new Map();
  const frames = new Map();
  let nextFrameId = 1;

  const composer = {
    tagName: "DIV",
    isContentEditable: true,
    focusCount: 0,
    matches(selector) {
      return selector === "[data-composer-input]";
    },
    focus() {
      composer.focusCount += 1;
    },
  };

  const document = {
    activeElement: active,
    body: active,
    querySelector(selector) {
      return selector === "[data-composer-input]" ? composer : null;
    },
    querySelectorAll() {
      return [];
    },
  };

  const window = {
    document,
    navigator: { getGamepads: () => [pad] },
    KeyboardEvent: FakeKeyboardEvent,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    removeEventListener(type, handler) {
      if (listeners.get(type) === handler) listeners.delete(type);
    },
    requestAnimationFrame(callback) {
      const id = nextFrameId;
      nextFrameId += 1;
      frames.set(id, callback);
      return id;
    },
    clearTimeout(id) {
      globalThis.clearTimeout(id);
    },
    setTimeout(callback, milliseconds) {
      return globalThis.setTimeout(callback, milliseconds);
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    fetch: fetchImpl,
    setInterval() {
      return 0;
    },
    clearInterval() {},
  };

  return { window, pad, buttons, events, active, composer, listeners, frames };
}

function mount(harness, config, services = {}) {
  if (config !== undefined) harness.window.__DSH_GAMEPAD_CONFIG__ = config;
  globalThis.window = harness.window;
  globalThis.document = harness.window.document;
  const client = registration.factory(() => {
    throw new Error("el plugin gamepad no debe requerir módulos del navegador");
  });
  const ctx = {
    effect(callback) {
      harness.cleanup = callback();
    },
    get(name) {
      return services[name];
    },
  };
  client.apply(ctx);
  return client;
}

function tick(harness, now) {
  const pending = [...harness.frames.values()];
  harness.frames.clear();
  for (const callback of pending) callback(now);
}

function press(harness, index, pressed = true) {
  harness.buttons[index].pressed = pressed;
}

test("un D-pad arriba emite keydown/keyup ArrowUp reales", () => {
  const harness = createHarness();
  mount(harness);

  press(harness, 12);
  tick(harness, 1000);

  assert.equal(harness.events.length, 1);
  const down = harness.events[0];
  assert.equal(down.type, "keydown");
  assert.equal(down.key, "ArrowUp");
  assert.equal(down.code, "ArrowUp");
  assert.equal(down.keyCode, 38);
  assert.equal(down.bubbles, true);
  assert.equal(down.cancelable, true);
  assert.equal(down.repeat, false);
  assert.equal(down.target, harness.active);

  press(harness, 12, false);
  tick(harness, 1100);

  const up = harness.events.at(-1);
  assert.equal(up.type, "keyup");
  assert.equal(up.key, "ArrowUp");
  assert.equal(up.code, "ArrowUp");
  harness.cleanup();
});

test("las flechas del mando llegan también a un textarea enfocado", () => {
  const harness = createHarness({ tagName: "TEXTAREA" });
  mount(harness);

  press(harness, 13);
  tick(harness, 0);

  assert.equal(harness.events.length, 1);
  assert.equal(harness.events[0].key, "ArrowDown");
  assert.equal(harness.events[0].target, harness.active);
  harness.cleanup();
});

test("mantener el D-pad repite con throttle de 140 ms", () => {
  const harness = createHarness();
  mount(harness);

  press(harness, 12);
  tick(harness, 0);
  tick(harness, 100);
  tick(harness, 140);
  tick(harness, 200);
  tick(harness, 280);

  const downs = harness.events.filter((event) => event.type === "keydown");
  assert.equal(downs.length, 3);
  assert.equal(downs[0].repeat, false);
  assert.equal(downs[1].repeat, true);
  assert.equal(downs[2].repeat, true);
  harness.cleanup();
});

test("B y X emiten sus teclas; A e Y quedan para el motor", () => {
  const harness = createHarness();
  mount(harness);

  for (const index of [1, 2]) press(harness, index);
  press(harness, 0);
  press(harness, 3);
  tick(harness, 0);

  const keys = harness.events.map((event) => `${event.type}:${event.key}${event.shiftKey ? "+shift" : ""}`);
  assert.deepEqual(keys, [
    "keydown:Escape",
    "keydown:Backspace",
  ]);
  harness.cleanup();
});

test("L3 manda Tab y R3 manda Enter", () => {
  const harness = createHarness();
  mount(harness);

  press(harness, 10);
  tick(harness, 0);
  press(harness, 10, false);
  press(harness, 11);
  tick(harness, 100);

  assert.deepEqual(harness.events.filter((event) => event.type === "keydown").map((event) => event.key), ["Tab", "Enter"]);
  harness.cleanup();
});

test("el orden prioriza preguntas, terminadas sin abrir, trabajando y cierre", () => {
  const harness = createHarness();
  const opened = [];
  let current = "idle-old";
  const byId = {
    q: { updatedAt: 500 },
    done: { updatedAt: 600 },
    "work-old": { updatedAt: 100, running: true },
    "work-new": { updatedAt: 200, running: true },
    "idle-old": { updatedAt: 300 },
    "idle-new": { updatedAt: 400 },
  };
  const status = new Map([
    ["q", { pendingInteraction: { kind: "question" } }],
    ["done", { completionUnread: true }],
    ["work-old", { running: true }],
    ["work-new", { running: true }],
  ]);
  const sessions = {
    list: { getSnapshot: () => ({ ids: ["q", "done", "work-old", "work-new", "idle-old", "idle-new"], byId }) },
    retainInfo: (id) => ({ getSnapshot: () => ({ retainedBy: { mainView: id === current ? 1 : 0 } }) }),
  };
  const uiWorkspace = {
    openSession(id) {
      opened.push(id);
      current = id;
    },
  };
  const workspaces = { list: { getSnapshot: () => ({ items: [], archivedSessionIds: [] }) } };
  const uiSession = { sessionStatus: { getSnapshot: () => status } };
  mount(harness, undefined, { sessions, uiWorkspace, workspaces, uiSession });

  press(harness, 5);
  tick(harness, 0);
  press(harness, 5, false);
  tick(harness, 100);
  press(harness, 5);
  tick(harness, 200);

  assert.deepEqual(opened, ["q", "done"]);
  harness.cleanup();
});

test("R recorre los 5 agentes sin repetir y L vuelve atrás", () => {
  const harness = createHarness();
  const opened = [];
  let current = "w1";
  const byId = {
    w1: { updatedAt: 100, running: true },
    w2: { updatedAt: 200, running: true },
    w3: { updatedAt: 300, running: true },
    w4: { updatedAt: 400, running: true },
    w5: { updatedAt: 500, running: true },
  };
  const status = new Map(Object.keys(byId).map((id) => [id, { running: true }]));
  const sessions = {
    list: { getSnapshot: () => ({ ids: ["w1", "w2", "w3", "w4", "w5"], byId }) },
    retainInfo: (id) => ({ getSnapshot: () => ({ retainedBy: { mainView: id === current ? 1 : 0 } }) }),
  };
  const uiWorkspace = {
    openSession(id) {
      opened.push(id);
      current = id;
    },
  };
  const workspaces = { list: { getSnapshot: () => ({ items: [], archivedSessionIds: [] }) } };
  const uiSession = { sessionStatus: { getSnapshot: () => status } };
  mount(harness, undefined, { sessions, uiWorkspace, workspaces, uiSession });

  const pressAndRelease = (button, at) => {
    press(harness, button);
    tick(harness, at);
    press(harness, button, false);
    tick(harness, at + 20);
  };

  for (let round = 0; round < 5; round += 1) pressAndRelease(5, round * 100);
  assert.deepEqual(opened, ["w2", "w3", "w4", "w5", "w1"]);

  opened.length = 0;
  pressAndRelease(4, 700);
  pressAndRelease(4, 800);
  assert.deepEqual(opened, ["w5", "w4"]);
  harness.cleanup();
});

test("sin foco en la pestaña no manda teclas", () => {
  const harness = createHarness();
  mount(harness);
  harness.window.document.hasFocus = () => false;

  press(harness, 12);
  tick(harness, 0);

  assert.equal(harness.events.length, 0);
  harness.cleanup();
});

test("R no entra a sesiones inactivas, solo a las activas", () => {
  const harness = createHarness();
  const opened = [];
  let current = "idle";
  const byId = { idle: { updatedAt: 900 }, work: { updatedAt: 100, running: true } };
  const status = new Map([["work", { running: true }]]);
  const sessions = {
    list: { getSnapshot: () => ({ ids: ["idle", "work"], byId }) },
    retainInfo: (id) => ({ getSnapshot: () => ({ retainedBy: { mainView: id === current ? 1 : 0 } }) }),
  };
  const uiWorkspace = { openSession(id) { opened.push(id); current = id; } };
  const workspaces = { list: { getSnapshot: () => ({ items: [], archivedSessionIds: [] }) } };
  mount(harness, undefined, { sessions, uiWorkspace, workspaces, uiSession: { sessionStatus: { getSnapshot: () => status } } });

  press(harness, 5);
  tick(harness, 0);
  press(harness, 5, false);
  tick(harness, 100);
  press(harness, 5);
  tick(harness, 200);

  assert.deepEqual(opened, ["work"]);
  harness.cleanup();
});

test("con una pregunta abierta la cruceta elige opciones", () => {
  const harness = createHarness();
  const picked = [];
  const options = [
    {
      checked: true,
      getAttribute(name) { return name === "aria-checked" ? String(this.checked) : null; },
      click() { options.forEach((option) => { option.checked = false; }); this.checked = true; picked.push(options.indexOf(this)); },
    },
    {
      checked: false,
      getAttribute(name) { return name === "aria-checked" ? String(this.checked) : null; },
      click() { options.forEach((option) => { option.checked = false; }); this.checked = true; picked.push(options.indexOf(this)); },
    },
  ];
  mount(harness);
  harness.window.document.querySelectorAll = (selector) => (
    String(selector).includes("data-option-row") ? options : []
  );

  press(harness, 13);
  tick(harness, 0);
  press(harness, 13, false);
  press(harness, 12);
  tick(harness, 100);

  assert.deepEqual(picked, [1, 0]);
  harness.cleanup();
});

test("L y R cambian de sesión con los servicios del arnés", () => {
  const harness = createHarness();
  const opened = [];
  let current = "a";
  const sessions = {
    list: { getSnapshot: () => ({ ids: ["a", "b", "c"], byId: { a: { running: true }, b: { running: true }, c: { running: true } } }) },
    retainInfo: (id) => ({
      getSnapshot: () => ({ retainedBy: { mainView: id === current ? 1 : 0 } }),
    }),
  };
  const uiWorkspace = {
    openSession(id) {
      opened.push(id);
      current = id;
    },
  };
  const workspaces = { list: { getSnapshot: () => ({ items: [], archivedSessionIds: [] }) } };
  const status = new Map(["a", "b", "c"].map((id) => [id, { running: true }]));
  mount(harness, undefined, { sessions, uiWorkspace, workspaces, uiSession: { sessionStatus: { getSnapshot: () => status } } });

  press(harness, 5);
  tick(harness, 0);
  press(harness, 5, false);
  tick(harness, 140);
  press(harness, 5);
  tick(harness, 200);
  assert.deepEqual(opened, ["b", "c"]);

  press(harness, 5, false);
  press(harness, 4);
  tick(harness, 300);
  assert.deepEqual(opened, ["b", "c", "b"]);
  harness.cleanup();
});

test("Start crea una sesión nueva cuando ya hay conversación", async () => {
  const harness = createHarness();
  let started = 0;
  const sessions = {
    list: { getSnapshot: () => ({ ids: ["a"], byId: { a: { updatedAt: 10, blank: false } } }) },
    retainInfo: (id) => ({ getSnapshot: () => ({ retainedBy: { mainView: id === "a" ? 1 : 0 } }) }),
  };
  const uiWorkspace = { startSession: () => { started += 1; } };
  mount(harness, undefined, { sessions, uiWorkspace, workspaces: { list: { getSnapshot: () => ({ items: [], archivedSessionIds: [] }) } } });

  press(harness, 9);
  tick(harness, 0);
  await new Promise((resolve) => setTimeout(resolve, 160));

  assert.equal(started, 1);
  assert.equal(harness.events.length, 0);
  harness.cleanup();
});

test("Start en una sesión vacía abre el selector de carpeta", async () => {
  const harness = createHarness();
  const calls = [];
  const sessions = {
    list: { getSnapshot: () => ({ ids: ["nueva"], byId: { nueva: { updatedAt: 10, blank: true } } }) },
    retainInfo: (id) => ({ getSnapshot: () => ({ retainedBy: { mainView: id === "nueva" ? 1 : 0 } }) }),
  };
  const uiWorkspace = {
    pickDirectory: async () => { calls.push("pick"); return "/tmp/proyecto"; },
    openWorkspace: async (id) => { calls.push("open:" + id); },
    startSession: () => { calls.push("start"); },
  };
  const workspaces = {
    create: async (input) => { calls.push("create:" + input.path); return { workspaceId: "w1" }; },
    list: { getSnapshot: () => ({ items: [], archivedSessionIds: [] }) },
  };
  mount(harness, undefined, { sessions, uiWorkspace, workspaces });

  press(harness, 9);
  tick(harness, 0);
  await new Promise((resolve) => setTimeout(resolve, 200));

  assert.deepEqual(calls, ["pick", "create:/tmp/proyecto", "open:w1"]);
  harness.cleanup();
});

test("la palanca respeta la deadzone y solo responde pasado 0.35", () => {
  const harness = createHarness();
  mount(harness, { sticks: true });

  harness.pad.axes = [0, -0.2, 0, 0];
  tick(harness, 0);
  assert.equal(harness.events.length, 0);

  harness.pad.axes = [0, -0.9, 0, 0];
  tick(harness, 100);
  assert.equal(harness.events.at(-1).key, "ArrowUp");

  harness.pad.axes = [0.9, 0, 0, 0];
  harness.events.length = 0;
  tick(harness, 300);
  assert.equal(harness.events.at(-1).key, "ArrowRight");
  harness.cleanup();
});

test("la configuración del navegador ajusta deadzone y apaga botones", () => {
  const harness = createHarness();
  mount(harness, { deadzone: 0.6, dpad: { 12: null }, sticks: true });

  harness.pad.axes = [0, -0.5, 0, 0];
  tick(harness, 0);
  assert.equal(harness.events.length, 0);

  press(harness, 12);
  tick(harness, 100);
  assert.equal(harness.events.length, 0, "dpad 12 quedó apagado por configuración");

  harness.pad.axes = [0, -0.8, 0, 0];
  tick(harness, 300);
  assert.equal(harness.events.at(-1).key, "ArrowUp");
  harness.cleanup();
});

test("desconectar el mando suelta las teclas apretadas", () => {
  const harness = createHarness();
  mount(harness);

  assert.deepEqual([...harness.listeners.keys()].sort(), [
    "gamepadconnected",
    "gamepaddisconnected",
  ]);

  press(harness, 12);
  tick(harness, 0);
  assert.equal(harness.events.length, 1);

  harness.listeners.get("gamepaddisconnected")();
  assert.equal(harness.events.at(-1).type, "keyup");
  assert.equal(harness.events.at(-1).key, "ArrowUp");
  harness.cleanup();
});

test("al desmontar cancela el frame, quita listeners y suelta teclas", () => {
  const harness = createHarness();
  mount(harness);

  press(harness, 12);
  tick(harness, 0);
  assert.equal(harness.frames.size, 1);

  harness.cleanup();

  assert.equal(harness.events.at(-1).type, "keyup");
  assert.equal(harness.frames.size, 0);
  assert.equal(harness.listeners.size, 0);
});

test("con el lanzador abierto la GUI cede los botones", async () => {
  const harness = createHarness({
    fetch: async () => ({ ok: true, json: async () => ({ owner: "launcher" }) }),
  });
  mount(harness);
  await new Promise((resolve) => setImmediate(resolve));

  press(harness, 12);
  press(harness, 4);
  tick(harness, 0);
  tick(harness, 16);

  assert.equal(harness.events.length, 0, "el mando es del lanzador, no de la GUI");
  harness.cleanup();
});

test("sin lanzador abierto la GUI sigue manejando el mando", async () => {
  const harness = createHarness({
    fetch: async () => ({ ok: true, json: async () => ({ owner: "free" }) }),
  });
  mount(harness);
  await new Promise((resolve) => setImmediate(resolve));

  press(harness, 12);
  tick(harness, 0);

  assert.equal(harness.events.length, 1, "el D-pad sigue siendo flecha");
  harness.cleanup();
});

test("si el rutero no contesta, la GUI no se rompe", async () => {
  const harness = createHarness({
    fetch: async () => {
      throw new Error("sin conexión");
    },
  });
  mount(harness);
  await new Promise((resolve) => setImmediate(resolve));

  press(harness, 12);
  tick(harness, 0);

  assert.equal(harness.events.length, 1, "la GUI no depende del rutero");
  harness.cleanup();
});
