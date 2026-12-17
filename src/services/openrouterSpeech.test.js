// Contracts of the OpenRouter voice route: rich speech generation (catalog, per-candidate formats,
// fallbacks, warnings), the compatible openRouterSpeech wrapper, and the Gemini TTS delegation.
// No test uses a real key: keys live only in in-memory localStorage.
import test from "node:test";
import assert from "node:assert/strict";

const PREFS_KEY = "espaco-branco:openrouter-prefs";
const OR_KEY = "espaco-branco:openrouter-api-key";
const storage = new Map();

globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
};

let objectUrls = [];
globalThis.URL.createObjectURL = (blob) => {
  objectUrls.push(blob);
  return `blob:mock-${objectUrls.length}`;
};

const { openRouterSpeech, openRouterGenerateSpeech } = await import("./openrouter.js");
const { callGeminiTTSAPI } = await import("./gemini.js");

let calls;

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function installFetch(handler) {
  globalThis.fetch = async (url, options = {}) => {
    const call = {
      url: String(url),
      options,
      body: options.body ? JSON.parse(options.body) : null,
    };
    calls.push(call);
    return handler(call);
  };
}

function configure({ openRouterKey = "", speech, routing } = {}) {
  storage.clear();
  storage.set("espaco-branco:gemini-api-key", "gemini-test");
  if (openRouterKey) {
    storage.set(OR_KEY, openRouterKey);
    // OpenRouter only takes over when it is the active provider.
    storage.set("espaco-branco:active-provider", "openrouter");
  }
  storage.set(
    PREFS_KEY,
    JSON.stringify({
      functions: {
        speech: speech || { model: "", fallbacks: [], voice: "", responseFormat: "" },
      },
      routing,
    }),
  );
}

const speechCalls = () => calls.filter((call) => call.url.endsWith("/audio/speech"));
const catalogCalls = () => calls.filter((call) => call.url.includes("/audio/speech/models"));

const mp3Audio = () =>
  new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { "Content-Type": "audio/mpeg" } });

// Model already normalized, for direct injection into the service (deterministic against the catalog cache).
const speechCatalogModel = (id, { voices = [], formats = [] } = {}) => ({
  id,
  name: id,
  description: id,
  contextLength: 128000,
  inputModalities: ["text"],
  outputModalities: voices.length || formats.length ? ["text", "speech"] : ["text"],
  supportedParameters: [],
  pricing: {},
  speech: voices.length || formats.length ? { voiceValues: voices, responseFormatValues: formats } : null,
});

// Raw model from GET /audio/speech/models with a typed speech descriptor.
const rawSpeechModel = (id, { voices = [], formats = [] } = {}) => ({
  id,
  name: id,
  description: id,
  context_length: 128000,
  architecture: { input_modalities: ["text"], output_modalities: ["text"] },
  supported_parameters: [],
  pricing: { prompt: "0", completion: "0" },
  output_modalities:
    voices.length || formats.length
      ? [
          "text",
          {
            type: "speech",
            ...(voices.length ? { voice: { values: voices } } : {}),
            ...(formats.length ? { response_format: { values: formats } } : {}),
          },
        ]
      : ["text"],
});

test.beforeEach(() => {
  calls = [];
  objectUrls = [];
  configure();
  installFetch(() => {
    throw new Error("fetch inesperado");
  });
});

// This test comes first: before any successful fetch, the catalog cache is still empty
// and the unavailable-catalog path (503) is genuinely exercised.
test("without an available catalog, only the primary is used, without unverified fallbacks, with a warning", async () => {
  configure({ openRouterKey: "sk-test", speech: { model: "voz/a", fallbacks: ["voz/b"], voice: "alloy", responseFormat: "" } });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({}, 503);
    return mp3Audio();
  });

  const result = await openRouterGenerateSpeech({ model: "voz/a", fallbacks: ["voz/b"], input: "Oi", voice: "alloy" });

  assert.deepEqual(
    speechCalls().map((call) => call.body.model),
    ["voz/a"],
  );
  assert.ok(result.warning);
  assert.match(result.warning, /confirmad/i);
  assert.equal(result.model, "voz/a");
});

test("POST /audio/speech with model, input, voice and response_format; output_delivery never appears", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) {
      return jsonResponse({
        data: [
          rawSpeechModel("voz/a", { voices: ["alloy"], formats: ["mp3"] }),
          rawSpeechModel("voz/b", { voices: ["alloy"], formats: ["mp3"] }),
        ],
      });
    }
    return mp3Audio();
  });

  const result = await openRouterGenerateSpeech({ model: "voz/a", input: "Olá mundo", voice: "alloy" });

  assert.equal(catalogCalls().length, 1);
  assert.equal(speechCalls().length, 1);
  assert.equal(speechCalls()[0].url, "https://openrouter.ai/api/v1/audio/speech");
  assert.equal(speechCalls()[0].options.method, "POST");
  assert.equal(speechCalls()[0].body.model, "voz/a");
  assert.equal(speechCalls()[0].body.input, "Olá mundo");
  assert.equal(speechCalls()[0].body.voice, "alloy");
  assert.equal(speechCalls()[0].body.response_format, "mp3");
  assert.equal(speechCalls()[0].body.output_delivery, undefined);
  assert.equal(speechCalls()[0].options.headers.Authorization, "Bearer sk-test");
  assert.ok(result.blob instanceof Blob);
  assert.equal(result.blob.type, "audio/mpeg");
  assert.equal(result.model, "voz/a");
  assert.equal(result.voice, "alloy");
  assert.equal(result.responseFormat, "mp3");
  assert.equal(result.sampleRate, null);
  assert.equal(result.sampleRateAssumed, false);
});

test("a fallback that does not accept the chosen voice is skipped before any POST", async () => {
  const catalog = [
    rawSpeechModel("voz/a", { voices: ["alloy"], formats: ["mp3"] }),
    rawSpeechModel("voz/nova", { voices: ["nova"], formats: ["mp3"] }),
    rawSpeechModel("voz/b", { voices: ["alloy"], formats: ["mp3"] }),
  ];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    if (call.body.model === "voz/a") return jsonResponse({ error: { message: "limite" } }, 429);
    return mp3Audio();
  });

  const result = await openRouterGenerateSpeech({
    model: "voz/a",
    fallbacks: ["voz/nova", "voz/b"],
    input: "Oi",
    voice: "alloy",
    catalog: [
      speechCatalogModel("voz/a", { voices: ["alloy"], formats: ["mp3"] }),
      speechCatalogModel("voz/nova", { voices: ["nova"], formats: ["mp3"] }),
      speechCatalogModel("voz/b", { voices: ["alloy"], formats: ["mp3"] }),
    ],
  });

  // voz/nova does not speak "alloy" — out before the POST; voz/b receives the next attempt.
  assert.deepEqual(
    speechCalls().map((call) => call.body.model),
    ["voz/a", "voz/b"],
  );
  assert.equal(result.model, "voz/b");
});

test("429 on the primary tries the next compatible one and returns the effective model", async () => {
  const catalog = [
    rawSpeechModel("voz/a", { voices: ["alloy"], formats: ["mp3"] }),
    rawSpeechModel("voz/b", { voices: ["alloy"], formats: ["mp3"] }),
  ];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    if (call.body.model === "voz/a") return jsonResponse({ error: { message: "limite" } }, 429);
    return mp3Audio();
  });

  const result = await openRouterGenerateSpeech({
    model: "voz/a",
    fallbacks: ["voz/b"],
    input: "Oi",
    voice: "alloy",
    catalog: [
      speechCatalogModel("voz/a", { voices: ["alloy"], formats: ["mp3"] }),
      speechCatalogModel("voz/b", { voices: ["alloy"], formats: ["mp3"] }),
    ],
  });

  assert.equal(result.model, "voz/b");
  assert.deepEqual(
    speechCalls().map((call) => call.body.model),
    ["voz/a", "voz/b"],
  );
});

test("401 and cancellation stop without another attempt", async () => {
  const catalog = [rawSpeechModel("voz/a", { voices: ["alloy"] })];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return jsonResponse({ error: { message: "unauthorized" } }, 401);
  });

  await assert.rejects(
    () =>
      openRouterGenerateSpeech({
        model: "voz/a",
        fallbacks: ["voz/b"],
        input: "Oi",
        voice: "alloy",
        catalog: [speechCatalogModel("voz/a", { voices: ["alloy"] })],
      }),
    (error) => error.status === 401,
  );
  assert.equal(speechCalls().length, 1);

  const abort = new Error("cancelado");
  abort.name = "AbortError";
  calls = [];
  installFetch(() => {
    throw abort;
  });
  await assert.rejects(
    () => openRouterGenerateSpeech({ model: "voz/a", input: "Oi", voice: "alloy" }),
    (error) => error === abort,
  );
  assert.equal(speechCalls().length, 1);
});

test("a missing voice with a catalog announcing voices requires an explicit choice before the POST", async () => {
  const catalog = [rawSpeechModel("voz/a", { voices: ["alloy", "nova"], formats: ["mp3"] })];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return mp3Audio();
  });

  await assert.rejects(
    () =>
      openRouterGenerateSpeech({
        model: "voz/a",
        input: "Oi",
        catalog: [speechCatalogModel("voz/a", { voices: ["alloy", "nova"], formats: ["mp3"] })],
      }),
    /voz/i,
  );
  assert.equal(speechCalls().length, 0);
});

test("a manual voice unknown to the catalog is allowed, with a warning and no support claim", async () => {
  const catalog = [rawSpeechModel("voz/a", { voices: ["alloy"], formats: ["mp3"] })];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return mp3Audio();
  });

  const result = await openRouterGenerateSpeech({
    model: "voz/a",
    input: "Oi",
    voice: "voz-manual",
    catalog: [speechCatalogModel("voz/a", { voices: ["alloy"], formats: ["mp3"] })],
  });

  assert.equal(speechCalls().length, 1);
  assert.equal(speechCalls()[0].body.voice, "voz-manual");
  assert.equal(result.voice, "voz-manual");
  assert.ok(result.warning, "the contract must expose that the voice is not confirmed by the catalog");
  assert.match(result.warning, /confirmad/i);
  assert.match(result.warning, /voz\/a/);
});

test("the voice warning follows the effective model: a fallback confirming the voice does not inherit the primary's warning", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "voz/a") return jsonResponse({ error: { message: "limite" } }, 429);
    return mp3Audio();
  });

  const result = await openRouterGenerateSpeech({
    model: "voz/a",
    fallbacks: ["voz/b"],
    input: "Oi",
    voice: "nova",
    catalog: [
      speechCatalogModel("voz/a", { voices: ["alloy"], formats: ["mp3"] }),
      speechCatalogModel("voz/b", { voices: ["nova"], formats: ["mp3"] }),
    ],
  });

  assert.equal(result.model, "voz/b");
  assert.equal(result.voice, "nova");
  assert.equal(result.warning, undefined, "voz/b confirms the new voice — the primary's warning must not leak");
});

test("a persisted format is not silently swapped; an incompatible candidate leaves before the POST", async () => {
  const catalog = [
    rawSpeechModel("voz/a", { voices: ["alloy"], formats: ["mp3"] }),
    rawSpeechModel("voz/wav", { voices: ["alloy"], formats: ["wav"] }),
  ];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return new Response(new Uint8Array([9, 9]), { status: 200, headers: { "Content-Type": "audio/wav" } });
  });

  const result = await openRouterGenerateSpeech({
    model: "voz/a",
    fallbacks: ["voz/wav"],
    input: "Oi",
    voice: "alloy",
    responseFormat: "wav",
    catalog: [
      speechCatalogModel("voz/a", { voices: ["alloy"], formats: ["mp3"] }),
      speechCatalogModel("voz/wav", { voices: ["alloy"], formats: ["wav"] }),
    ],
  });

  assert.deepEqual(
    speechCalls().map((call) => call.body.model),
    ["voz/wav"],
  );
  assert.equal(speechCalls()[0].body.response_format, "wav");
  assert.equal(result.responseFormat, "wav");
});

test("a persisted format with no compatible candidate fails explicitly before the POST", async () => {
  const catalog = [rawSpeechModel("voz/a", { voices: ["alloy"], formats: ["mp3"] })];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return mp3Audio();
  });

  await assert.rejects(
    () =>
      openRouterGenerateSpeech({
        model: "voz/a",
        input: "Oi",
        voice: "alloy",
        responseFormat: "flac",
        catalog: [speechCatalogModel("voz/a", { voices: ["alloy"], formats: ["mp3"] })],
      }),
    (error) => error.code === "NO_COMPATIBLE_MODEL" || /voz ou formato/i.test(error.message),
  );
  assert.equal(speechCalls().length, 0);
});

test("automatic format per candidate: mp3 preferred, pcm and wav when announced", async () => {
  const catalog = [
    rawSpeechModel("voz/pcm", { voices: ["alloy"], formats: ["pcm", "wav"] }),
    rawSpeechModel("voz/mp3", { voices: ["alloy"], formats: ["mp3", "pcm"] }),
  ];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    if (call.body.model === "voz/mp3") return mp3Audio();
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 200,
      headers: { "Content-Type": "audio/pcm;rate=48000" },
    });
  });

  // The primary announces pcm+wav (no mp3): the automatic choice is pcm.
  const result = await openRouterGenerateSpeech({
    model: "voz/pcm",
    input: "Oi",
    voice: "alloy",
    catalog: [
      speechCatalogModel("voz/pcm", { voices: ["alloy"], formats: ["pcm", "wav"] }),
      speechCatalogModel("voz/mp3", { voices: ["alloy"], formats: ["mp3", "pcm"] }),
    ],
  });

  assert.equal(speechCalls()[0].body.response_format, "pcm");
  assert.equal(result.responseFormat, "pcm");
  assert.equal(result.sampleRate, 48000);
  assert.equal(result.sampleRateAssumed, false);
  assert.equal(result.blob.type, "audio/wav", "raw PCM is wrapped in WAV");

  // A fallback that only announces mp3 receives mp3 (format per candidate).
  calls = [];
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    if (call.body.model === "voz/pcm") return jsonResponse({ error: { message: "limite" } }, 429);
    return mp3Audio();
  });
  const viaFallback = await openRouterGenerateSpeech({
    model: "voz/pcm",
    fallbacks: ["voz/mp3"],
    input: "Oi",
    voice: "alloy",
    catalog: [
      speechCatalogModel("voz/pcm", { voices: ["alloy"], formats: ["pcm"] }),
      speechCatalogModel("voz/mp3", { voices: ["alloy"], formats: ["mp3"] }),
    ],
  });

  assert.equal(viaFallback.model, "voz/mp3");
  assert.equal(speechCalls()[1].body.response_format, "mp3");
  assert.equal(viaFallback.blob.type, "audio/mpeg");
});

test("pcm without a published rate uses 24 kHz and marks sampleRateAssumed", async () => {
  const catalog = [rawSpeechModel("voz/a", { voices: ["alloy"], formats: ["pcm"] })];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { "Content-Type": "audio/pcm" } });
  });

  const result = await openRouterGenerateSpeech({
    model: "voz/a",
    input: "Oi",
    voice: "alloy",
    catalog: [speechCatalogModel("voz/a", { voices: ["alloy"], formats: ["pcm"] })],
  });

  assert.equal(result.blob.type, "audio/wav");
  assert.equal(result.sampleRate, 24000);
  assert.equal(result.sampleRateAssumed, true);
});

test("an announced wav keeps audio/wav and is not rewrapped", async () => {
  const catalog = [rawSpeechModel("voz/a", { voices: ["alloy"], formats: ["wav"] })];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return new Response(new Uint8Array([5, 6, 7]), { status: 200, headers: { "Content-Type": "audio/wav" } });
  });

  const result = await openRouterGenerateSpeech({
    model: "voz/a",
    input: "Oi",
    voice: "alloy",
    catalog: [speechCatalogModel("voz/a", { voices: ["alloy"], formats: ["wav"] })],
  });

  assert.equal(speechCalls()[0].body.response_format, "wav");
  assert.equal(result.blob.type, "audio/wav");
  assert.equal(result.sampleRate, null);
  assert.equal(result.sampleRateAssumed, false);
});

test("a saved model missing from the loaded catalog requires a choice before the POST", async () => {
  const catalog = [rawSpeechModel("voz/outra", { voices: ["alloy"] })];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return mp3Audio();
  });

  await assert.rejects(
    () =>
      openRouterGenerateSpeech({
        model: "voz/sumido",
        input: "Oi",
        voice: "alloy",
        catalog: [speechCatalogModel("voz/outra", { voices: ["alloy"] })],
      }),
    /voz\/sumido.*catálogo|catálogo.*voz\/sumido/i,
  );
  assert.equal(speechCalls().length, 0);
});

test("provider preserves routing and never sends require_parameters or max_price; the key only travels in the header", async () => {
  const catalog = [rawSpeechModel("voz/a", { voices: ["alloy"] })];
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/audio/speech/models")) return jsonResponse({ data: catalog });
    return mp3Audio();
  });

  const routing = {
    order: ["openai"],
    only: ["openai"],
    ignore: ["azure"],
    allowFallbacks: false,
    dataCollection: "deny",
    zdr: true,
    sort: "price",
    requireParameters: true,
    maxPrice: { prompt: "0.5", completion: "1", image: "2", request: "3" },
  };
  await openRouterGenerateSpeech({
    model: "voz/a",
    input: "Oi",
    voice: "alloy",
    routing,
    catalog: [speechCatalogModel("voz/a", { voices: ["alloy"] })],
  });

  assert.deepEqual(speechCalls()[0].body.provider, {
    allow_fallbacks: false,
    order: ["openai"],
    only: ["openai"],
    ignore: ["azure"],
    data_collection: "deny",
    zdr: true,
  });
  assert.equal(speechCalls()[0].body.provider.require_parameters, undefined);
  assert.equal(speechCalls()[0].body.provider.max_price, undefined);
  assert.ok(!speechCalls()[0].url.includes("sk-test"));
  assert.equal(speechCalls()[0].options.headers.Authorization, "Bearer sk-test");
});

test("openRouterSpeech remains a compatible wrapper and returns a Blob", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => mp3Audio());

  const blob = await openRouterSpeech({ model: "voz/wrapper", input: "Oi", voice: "alloy", responseFormat: "mp3" });

  assert.equal(speechCalls().length, 1);
  assert.equal(speechCalls()[0].body.model, "voz/wrapper");
  assert.equal(speechCalls()[0].body.response_format, "mp3");
  assert.equal(speechCalls()[0].body.voice, "alloy");
  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, "audio/mpeg");
});

test("without an OpenRouter key or a voice model, the Gemini TTS path and the string return remain", async () => {
  const geminiAudio = () =>
    jsonResponse({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;rate=24000", data: "AAAA" } }] } }],
    });

  // Without an OpenRouter key: Gemini candidates, string return, no POST /audio/speech.
  configure();
  installFetch(() => geminiAudio());
  let result = await callGeminiTTSAPI({ text: "Olá" });

  assert.equal(typeof result, "string");
  assert.match(result, /^blob:mock-/);
  assert.ok(calls.length >= 1);
  assert.ok(calls.every((call) => call.url.includes("generativelanguage.googleapis.com")));
  assert.ok(!calls.some((call) => call.url.includes("openrouter.ai")));

  // With a key, but without a configured voice model: the same Gemini path.
  configure({ openRouterKey: "sk-test", speech: { model: "", fallbacks: [], voice: "", responseFormat: "" } });
  installFetch(() => geminiAudio());
  result = await callGeminiTTSAPI({ text: "Olá" });

  assert.equal(typeof result, "string");
  assert.ok(!calls.some((call) => call.url.includes("openrouter.ai")));
});

test("callGeminiTTSAPI with a key and a voice model delegates to OpenRouter and keeps the string return", async () => {
  // The voice catalog is already cached by the POST test above (voz/a and voz/b valid).
  configure({
    openRouterKey: "sk-test",
    speech: { model: "voz/a", fallbacks: [], voice: "alloy", responseFormat: "" },
  });
  installFetch(() => mp3Audio());

  const result = await callGeminiTTSAPI({ text: "Olá" });

  assert.equal(typeof result, "string");
  assert.match(result, /^blob:mock-/);
  assert.deepEqual(
    speechCalls().map((call) => call.body.model),
    ["voz/a"],
  );
  const played = objectUrls.at(-1);
  assert.ok(played instanceof Blob);
  assert.equal(played.type, "audio/mpeg");
});
