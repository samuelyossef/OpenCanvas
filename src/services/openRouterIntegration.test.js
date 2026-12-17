// HTTP contracts of the OpenRouter flows (chat, Canvas, image, voice and Decisions) with a simulated fetch.
// No test uses a real key: the test key lives only in in-memory localStorage.
import test from "node:test";
import assert from "node:assert/strict";

function createLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const KEY_STORAGE = "espaco-branco:openrouter-api-key";
const FAKE_KEY = "sk-or-teste-000";

globalThis.window = { localStorage: createLocalStorage({ [KEY_STORAGE]: FAKE_KEY, "espaco-branco:active-provider": "openrouter" }) };

const openrouter = await import("./openrouter.js");
const { runWithModelFallback, keepCatalogCandidates, DEFAULT_ROUTING } = await import("./openrouterRouting.js");
const { supportsVoice, supportsResponseFormat, supportsStructured, supportsImageEdit } = await import("./openrouterCatalog.js");
const { decisionCandidates } = await import("./openrouterDecisions.js");

const realFetch = globalThis.fetch;
let calls = [];

/** Replaces the global fetch with a script: each call receives the next response in the queue. */
function scriptFetch(responses) {
  calls = [];
  const queue = [...responses];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init, body: init?.body ? JSON.parse(init.body) : null });
    const next = queue.shift();
    if (!next) throw new Error("fetch inesperado");
    return typeof next === "function" ? next() : next;
  };
}

function jsonResponse(status, body) {
  return () => Response.json(body, { status });
}

test.after(() => {
  globalThis.fetch = realFetch;
});

const CHAT_PAYLOAD = {
  contents: [{ role: "user", parts: [{ text: "Oi" }] }],
  generationConfig: {},
  tools: [{ google_search: {} }],
};

const OK_CHAT = jsonResponse(200, {
  model: "modelo/principal",
  choices: [{ message: { role: "assistant", content: "pronto" } }],
});

test("chat sends one model per request, without a models field, and does not repeat the primary", async () => {
  scriptFetch([OK_CHAT]);
  const res = await openrouter.openRouterGenerate(CHAT_PAYLOAD, "modelo/principal", undefined, {
    fallbacks: ["modelo/principal", "modelo/b", "modelo/c", "modelo/d", "modelo/e"],
    routing: DEFAULT_ROUTING,
  });
  assert.equal(res.ok, true);
  const body = calls[0].body;
  assert.equal(body.model, "modelo/principal");
  assert.equal(body.models, undefined);
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${FAKE_KEY}`);
  assert.equal(calls[0].url, "https://openrouter.ai/api/v1/chat/completions");
});

test("web search uses openrouter:web_search with exa, up to 3 searches and 5 results", async () => {
  scriptFetch([OK_CHAT]);
  await openrouter.openRouterGenerate(CHAT_PAYLOAD, "modelo/principal", undefined, { routing: DEFAULT_ROUTING });
  const search = calls[0].body.tools.find((t) => t.type === "openrouter:web_search");
  assert.deepEqual(search, {
    type: "openrouter:web_search",
    parameters: { engine: "exa", max_uses: 3, max_results: 5 },
  });
});

test("chat returns 401 without trying another model", async () => {
  scriptFetch([jsonResponse(401, { error: { code: 401, message: "chave inválida" } })]);
  const res = await openrouter.openRouterGenerate(CHAT_PAYLOAD, "modelo/principal", undefined, {
    fallbacks: ["modelo/b"],
    routing: DEFAULT_ROUTING,
  });
  assert.equal(res.status, 401);
  assert.equal(calls.length, 1);
});

test("runWithModelFallback: 401 stops the chain immediately", async () => {
  const tried = [];
  await assert.rejects(
    runWithModelFallback({
      modelIds: ["a", "b", "c"],
      request: async (id) => {
        tried.push(id);
        const err = new Error("sem acesso");
        err.status = 401;
        throw err;
      },
    }),
    (err) => err.status === 401
  );
  assert.deepEqual(tried, ["a"]);
});

test("runWithModelFallback: 429 moves to the next and skips incompatible models", async () => {
  const result = await runWithModelFallback({
    modelIds: ["a", "b", "c"],
    isCompatible: (id) => id !== "b",
    request: async (id) => {
      if (id === "a") {
        const err = new Error("limite");
        err.status = 429;
        throw err;
      }
      return `ok-${id}`;
    },
  });
  assert.equal(result.result, "ok-c");
  assert.equal(result.model, "c");
  assert.deepEqual(result.attempts, ["a", "c"]);
});

test("runWithModelFallback: cancellation never calls the next model", async () => {
  const controller = new AbortController();
  const tried = [];
  await assert.rejects(
    runWithModelFallback({
      modelIds: ["a", "b"],
      signal: controller.signal,
      request: async (id) => {
        tried.push(id);
        controller.abort();
        const err = new Error("cancelado");
        err.name = "AbortError";
        throw err;
      },
    }),
    (err) => err.name === "AbortError"
  );
  assert.deepEqual(tried, ["a"]);
});

test("runWithModelFallback: with no compatible candidate, its own error without a call", async () => {
  await assert.rejects(
    runWithModelFallback({ modelIds: ["a"], isCompatible: () => false, request: async () => "nunca" }),
    (err) => err.code === "NO_COMPATIBLE_MODEL"
  );
});

test("Decisions: at most 1 primary + 3 fallbacks, no repeats", () => {
  assert.deepEqual(decisionCandidates("a", ["b", "a", "c", "d", "e"]), ["a", "b", "c", "d"]);
});

test("Decisions: 401 stops without trying fallbacks", async () => {
  scriptFetch([jsonResponse(401, { error: { code: 401, message: "chave" } })]);
  await assert.rejects(
    openrouter.openRouterDecisions({ model: "d/a", fallbacks: ["d/b"], state: "x", questions: {} }),
    (err) => err.status === 401
  );
  assert.equal(calls.length, 1);
});

test("Decisions: 429 on the primary moves to the fallback and returns the model used", async () => {
  scriptFetch([
    jsonResponse(429, { error: { code: 429, message: "limite" } }),
    jsonResponse(200, { model: "d/b", answers: { intent: "text" } }),
  ]);
  const out = await openrouter.openRouterDecisions({ model: "d/a", fallbacks: ["d/b"], state: "x", questions: {} });
  assert.equal(out.model, "d/b");
  assert.deepEqual(out.answers, { intent: "text" });
  assert.deepEqual(calls.map((c) => c.body.model), ["d/a", "d/b"]);
});

test("image: does not send max_price or require_parameters", async () => {
  scriptFetch([jsonResponse(200, { data: [{ b64_json: "AAAA", media_type: "image/png" }] })]);
  const routing = { ...DEFAULT_ROUTING, requireParameters: true, maxPrice: { ...DEFAULT_ROUTING.maxPrice, request: "0.5" } };
  const out = await openrouter.openRouterImage({ model: "img/a", prompt: "gato", routing });
  assert.equal(out.dataUrl, "data:image/png;base64,AAAA");
  const provider = calls[0].body.provider || {};
  assert.equal("max_price" in provider, false);
  assert.equal("require_parameters" in provider, false);
  assert.equal(calls[0].url, "https://openrouter.ai/api/v1/images");
});

test("image: references go in input_references", async () => {
  scriptFetch([jsonResponse(200, { data: [{ b64_json: "AAAA" }] })]);
  await openrouter.openRouterImage({
    model: "img/a",
    prompt: "editar",
    inputReferences: ["data:image/png;base64,QUJD"],
    catalog: [{ id: "img/a", inputModalities: ["text", "image"], outputModalities: ["image"], supportedParameters: ["input_references"] }],
  });
  assert.deepEqual(calls[0].body.input_references, [{ type: "image_url", image_url: { url: "data:image/png;base64,QUJD" } }]);
});

test("voice: sends the chosen voice and format and returns audio", async () => {
  scriptFetch([
    () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } }),
  ]);
  const blob = await openrouter.openRouterSpeech({
    model: "voz/a",
    input: "Olá",
    voice: "alloy",
    responseFormat: "mp3",
    routing: DEFAULT_ROUTING,
  });
  assert.equal(calls[0].body.voice, "alloy");
  assert.equal(calls[0].body.response_format, "mp3");
  assert.equal(blob.type, "audio/mpeg");
});

test("voice pcm becomes WAV for the browser to play", async () => {
  scriptFetch([() => new Response(new Uint8Array(4), { status: 200 })]);
  const blob = await openrouter.openRouterSpeech({ model: "voz/a", input: "Oi", responseFormat: "pcm" });
  assert.equal(blob.type, "audio/wav");
});

test("voice: 401 error is thrown with the status preserved", async () => {
  scriptFetch([jsonResponse(401, { error: { code: 401, message: "chave" } })]);
  await assert.rejects(
    openrouter.openRouterSpeech({ model: "voz/a", input: "Oi" }),
    (err) => err.status === 401
  );
});

// Catalog filters used by Canvas, image and voice before anything is sent.
const CATALOG = [
  { id: "img/edit", outputModalities: ["image"], inputModalities: ["text", "image"], supportedParameters: ["input_references"] },
  { id: "img/gen", outputModalities: ["image"], inputModalities: ["text"], supportedParameters: [] },
  { id: "chat/structured", outputModalities: ["text"], inputModalities: ["text"], supportedParameters: ["structured_outputs"] },
  { id: "chat/plain", outputModalities: ["text"], inputModalities: ["text"], supportedParameters: [] },
  {
    id: "voz/a",
    outputModalities: ["speech"],
    inputModalities: ["text"],
    supportedParameters: [],
    speech: { voiceValues: ["alloy"], responseFormatValues: ["mp3"] },
  },
];

test("keepCatalogCandidates: removes ids outside the catalog and those that fail the predicate", () => {
  const kept = keepCatalogCandidates(CATALOG, ["img/gen", "img/edit", "sumiu"], supportsImageEdit);
  assert.deepEqual(kept, ["img/edit"]);
});

test("keepCatalogCandidates: empty catalog (network failure) keeps the list as is", () => {
  assert.deepEqual(keepCatalogCandidates([], ["a", "b"], supportsImageEdit), ["a", "b"]);
});

test("Canvas: fallbacks without structured output are removed", () => {
  const kept = keepCatalogCandidates(CATALOG, ["chat/plain", "chat/structured"], supportsStructured);
  assert.deepEqual(kept, ["chat/structured"]);
});

test("voice: only accepts a speech model, with the declared voice and format", () => {
  const model = CATALOG.find((m) => m.id === "voz/a");
  assert.equal(supportsVoice(model, "alloy"), true);
  assert.equal(supportsVoice(model, "outra"), false);
  assert.equal(supportsResponseFormat(model, "mp3"), true);
  assert.equal(supportsResponseFormat(model, "pcm"), false);
  assert.equal(supportsVoice(CATALOG[2], "alloy"), false);
});

// ===== Integrated verification: saved choices are preserved and provider hygiene holds on every route.

const PREFS_STORAGE = "espaco-branco:openrouter-prefs";

test("a saved choice is not deleted or replaced when the model disappears from the catalog", async () => {
  window.localStorage.setItem(
    PREFS_STORAGE,
    JSON.stringify({
      functions: {
        image: { model: "img/sumido", fallbacks: [] },
        speech: { model: "voz/sumido", fallbacks: [], voice: "alloy", responseFormat: "" },
        decisions: { model: "dec/sumido", fallbacks: [] },
      },
    })
  );
  // Dedicated catalogs load empty: the saved model is missing → explicit pre-POST error.
  scriptFetch([jsonResponse(200, { data: [] }), jsonResponse(200, { data: [] }), jsonResponse(200, { data: [] })]);

  await assert.rejects(
    openrouter.openRouterImage({ model: "img/sumido", prompt: "editar", inputReferences: ["data:image/png;base64,QUJD"] }),
    /img\/sumido/
  );
  await assert.rejects(
    openrouter.openRouterGenerateSpeech({ model: "voz/sumido", input: "Oi", voice: "alloy" }),
    /voz\/sumido/
  );
  await assert.rejects(
    openrouter.openRouterDecisions({ model: "dec/sumido", state: ["Resuma", { type: "image_url", image_url: { url: "data:image/png;base64,QUJD" } }], questions: {} }),
    /dec\/sumido/
  );

  const prefs = JSON.parse(window.localStorage.getItem(PREFS_STORAGE));
  assert.equal(prefs.functions.image.model, "img/sumido", "the image choice is not deleted");
  assert.equal(prefs.functions.speech.model, "voz/sumido", "the voice choice is not deleted");
  assert.equal(prefs.functions.decisions.model, "dec/sumido", "the Decisions choice is not deleted");
  // No upload happened: the errors came before any POST (the only calls are the
  // /models?output_modalities=... catalog fetches).
  assert.deepEqual(
    calls.map((c) => c.url).filter((url) => /\/api\/v1\/(images|audio\/speech|decisions)$/.test(url)),
    []
  );
});

test("no route outside Chat sends require_parameters or max_price, even with full routing", async () => {
  const routing = {
    ...DEFAULT_ROUTING,
    requireParameters: true,
    maxPrice: { prompt: "0.5", completion: "1", image: "2", request: "3" },
  };
  scriptFetch([
    jsonResponse(200, { data: [{ b64_json: "AAAA", media_type: "image/png" }] }),
    () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } }),
    jsonResponse(200, { model: "d/a", answers: { intent: "chat" } }),
  ]);

  await openrouter.openRouterImage({ model: "img/a", prompt: "gato", routing });
  await openrouter.openRouterSpeech({ model: "voz/a", input: "Oi", responseFormat: "mp3", routing });
  await openrouter.openRouterDecisions({ model: "d/a", state: "texto", questions: {}, routing });

  for (const call of calls) {
    const provider = call.body?.provider || {};
    assert.equal("require_parameters" in provider, false, `${call.url} must not send require_parameters`);
    assert.equal("max_price" in provider, false, `${call.url} must not send max_price`);
    assert.equal(String(call.url).includes(FAKE_KEY), false, "the key never appears in a URL");
  }
});
