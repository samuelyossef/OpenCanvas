// Testes de preferências OpenRouter por função e migração legada.
// Uses an in-memory localStorage; no test touches the real browser.
import test from "node:test";
import assert from "node:assert/strict";

function createLocalStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
  };
}

globalThis.window = { localStorage: createLocalStorage() };

const {
  getOpenRouterPrefs,
  getFunctionPrefs,
  setFunctionPrefs,
  setRouting,
  resetRouting,
  OPENROUTER_FUNCTIONS,
  DEFAULT_FUNCTION_PREFS,
  DEFAULT_ROUTING,
} = await import("./openrouterPrefs.js");

const PREFS_KEY = "espaco-branco:openrouter-prefs";
const LEGACY_MODEL_KEY = "espaco-branco:openrouter-model";

function resetStorage() {
  globalThis.window = { localStorage: createLocalStorage() };
}

test.beforeEach(resetStorage);

test("legacy openrouter/auto migrates to Chat and Canvas by default", () => {
  const prefs = getOpenRouterPrefs();
  assert.equal(prefs.functions.chat.model, "openrouter/auto");
  assert.equal(prefs.functions.canvas.model, "openrouter/auto");
  assert.equal(prefs.functions.image.model, "");
  assert.equal(prefs.functions.speech.model, "");
  assert.equal(prefs.functions.decisions.model, "");
});

test("saved legacy model migrates to Chat and Canvas, not to the other functions", () => {
  window.localStorage.setItem(LEGACY_MODEL_KEY, "acme/legacy-model");
  const prefs = getOpenRouterPrefs();
  assert.equal(prefs.functions.chat.model, "acme/legacy-model");
  assert.equal(prefs.functions.canvas.model, "acme/legacy-model");
  assert.equal(prefs.functions.image.model, "");
  assert.equal(prefs.functions.decisions.model, "");
});

test("an explicit saved choice is not overwritten by the legacy migration", () => {
  window.localStorage.setItem(LEGACY_MODEL_KEY, "acme/legacy-model");
  window.localStorage.setItem(
    PREFS_KEY,
    JSON.stringify({ functions: { chat: { model: "acme/chat-escolhido", fallbacks: [] } } }),
  );
  const prefs = getOpenRouterPrefs();
  assert.equal(prefs.functions.chat.model, "acme/chat-escolhido");
  assert.equal(prefs.functions.canvas.model, "acme/legacy-model");
});

test("malformed JSON in localStorage returns safe preferences", () => {
  window.localStorage.setItem(PREFS_KEY, "{nao-e-json");
  const prefs = getOpenRouterPrefs();
  assert.equal(prefs.functions.chat.model, "openrouter/auto");
  assert.deepEqual(prefs.functions.chat.fallbacks, []);
  assert.deepEqual(prefs.routing, DEFAULT_ROUTING);
});

test("valid JSON with an unexpected shape returns safe preferences", () => {
  for (const junk of ["42", "\"texto\"", "[1,2,3]", "null"]) {
    window.localStorage.setItem(PREFS_KEY, junk);
    const prefs = getOpenRouterPrefs();
    assert.equal(prefs.functions.chat.model, "openrouter/auto");
    assert.deepEqual(prefs.routing, DEFAULT_ROUTING);
    resetStorage();
  }
});

test("saved fallbacks are sanitized on read: strings, unique, without the primary, at most 3", () => {
  window.localStorage.setItem(
    PREFS_KEY,
    JSON.stringify({
      functions: {
        chat: { model: "m1", fallbacks: ["m1", "a", "a", "b", "c", "d", 42, null] },
      },
    }),
  );
  const prefs = getOpenRouterPrefs();
  assert.deepEqual(prefs.functions.chat.fallbacks, ["a", "b", "c"]);
});

test("setFunctionPrefs limits to 3 unique fallbacks and removes the primary", () => {
  const saved = setFunctionPrefs("chat", { model: "main", fallbacks: ["x", "y", "x", "z", "w", "main"] });
  assert.deepEqual(saved.fallbacks, ["x", "y", "z"]);
  assert.deepEqual(getFunctionPrefs("chat").fallbacks, ["x", "y", "z"]);
});

test("fallbacks are independent between functions", () => {
  setFunctionPrefs("chat", { model: "chat-model", fallbacks: ["c1", "c2"] });
  setFunctionPrefs("image", { model: "image-model", fallbacks: ["i1"] });
  assert.deepEqual(getFunctionPrefs("chat").fallbacks, ["c1", "c2"]);
  assert.deepEqual(getFunctionPrefs("image").fallbacks, ["i1"]);
  assert.deepEqual(getFunctionPrefs("canvas").fallbacks, []);
  assert.equal(getFunctionPrefs("speech").model, "");
});

test("setFunctionPrefs keeps function extras (speech voice and format)", () => {
  const saved = setFunctionPrefs("speech", {
    model: "acme/voice",
    fallbacks: ["acme/voice-2"],
    voice: "alloy",
    responseFormat: "mp3",
  });
  assert.equal(saved.voice, "alloy");
  assert.equal(saved.responseFormat, "mp3");
  assert.equal(getFunctionPrefs("speech").responseFormat, "mp3");
});

test("known functions remain exposed", () => {
  assert.deepEqual(OPENROUTER_FUNCTIONS, ["chat", "canvas", "image", "speech", "decisions"]);
  assert.deepEqual(Object.keys(DEFAULT_FUNCTION_PREFS), OPENROUTER_FUNCTIONS);
});

test("setRouting normalizes lists and order suppresses sort", () => {
  const routing = setRouting({ sort: "price", order: "zeta, alpha, zeta", only: "b,a", ignore: ["x", "x"] });
  assert.deepEqual(routing.order, ["zeta", "alpha"]);
  assert.equal(routing.sort, null);
  assert.deepEqual(routing.only, ["b", "a"]);
  assert.deepEqual(routing.ignore, ["x"]);
});

test("resetRouting restores the default without deleting models", () => {
  setFunctionPrefs("chat", { model: "meu/modelo" });
  setRouting({ sort: "price", zdr: true });
  const routing = resetRouting();
  assert.deepEqual(routing, DEFAULT_ROUTING);
  assert.equal(getFunctionPrefs("chat").model, "meu/modelo");
});
