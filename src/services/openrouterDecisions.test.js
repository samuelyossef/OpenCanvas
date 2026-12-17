// Contracts of the OpenRouter Decisions flow: pure state helpers, the service with catalog
// gating and model fallback, and the App integration (no silent Gemini fallback with uploads).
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

globalThis.FileReader = class {
  async readAsDataURL(file) {
    const bytes = await file.arrayBuffer();
    this.result = `data:${file.type};base64,${Buffer.from(bytes).toString("base64")}`;
    this.onload();
  }
};

const { decisionCandidates, isRetryableDecisionStatus, toDecisionsQuestions, toDecisionsState, stateRequirements, modelSupportsState } =
  await import("./openrouterDecisions.js");
const { openRouterDecide, openRouterDecisions } = await import("./openrouter.js");
const { callGeminiDecisionsAPI } = await import("./gemini.js");

const PNG_BASE64 = "iVBORw0KGgo=";

test("keeps a single text block as a string", () => {
  assert.equal(toDecisionsState([{ type: "text", text: "Olá" }]), "Olá");
});

test("converts text, image and PDF into OpenRouter parts", () => {
  const state = toDecisionsState([
    { type: "text", text: "Resuma" },
    { type: "image", inline_data: { mime_type: "image/png", data: PNG_BASE64 } },
    { type: "document", inline_data: { mime_type: "application/pdf", data: "JVBERi0=" } },
  ]);
  assert.deepEqual(state, [
    "Resuma",
    { type: "image_url", image_url: { url: `data:image/png;base64,${PNG_BASE64}` } },
    { type: "file", file: { filename: "anexo.pdf", file_data: "data:application/pdf;base64,JVBERi0=" } },
  ]);
});

test("audio becomes input_audio with data and format; video becomes video_url", () => {
  const state = toDecisionsState([
    { type: "text", text: "Ouça" },
    { type: "audio", inline_data: { mime_type: "audio/mpeg", data: "QUFE" } },
    { type: "video", inline_data: { mime_type: "video/mp4", data: "VklE" } },
  ]);
  assert.deepEqual(state, [
    "Ouça",
    { type: "input_audio", input_audio: { data: "QUFE", format: "mp3" } },
    { type: "video_url", video_url: { url: "data:video/mp4;base64,VklE" } },
  ]);
});

test("discards attachments without data and keeps only the text", () => {
  assert.equal(toDecisionsState([{ type: "text", text: "Oi" }, { type: "image", inline_data: {} }]), "Oi");
});

test("modality requirements are derived from the state", () => {
  assert.deepEqual(stateRequirements("texto puro"), { image: false, document: false, audio: false, video: false });
  assert.deepEqual(
    stateRequirements([
      "Resuma",
      { type: "image_url", image_url: { url: "data:image/png;base64,QQ==" } },
      { type: "file", file: { filename: "a.pdf", file_data: "data:application/pdf;base64,QQ==" } },
    ]),
    { image: true, document: true, audio: false, video: false },
  );
  assert.deepEqual(
    stateRequirements([
      { type: "input_audio", input_audio: { data: "QUFE", format: "mp3" } },
      { type: "video_url", video_url: { url: "data:video/mp4;base64,QQ==" } },
    ]),
    { image: false, document: false, audio: true, video: true },
  );
});

test("a model only covers the state with every required modality", () => {
  const requirements = { image: true, document: true, audio: false, video: false };
  assert.equal(
    modelSupportsState({ inputModalities: ["text", "image", "file"] }, requirements),
    true,
  );
  assert.equal(modelSupportsState({ inputModalities: ["text", "image"] }, requirements), false);
  assert.equal(modelSupportsState({ inputModalities: ["text", "document"] }, requirements), false);
  assert.equal(modelSupportsState(null, requirements), false);
  assert.equal(
    modelSupportsState({ inputModalities: ["text"] }, { image: false, document: false, audio: false, video: false }),
    true,
  );
  assert.equal(
    modelSupportsState({ inputModalities: ["text", "audio", "video"] }, { image: false, document: false, audio: true, video: true }),
    true,
  );
});

test("converts noul criteria from true_description/false_description to true/false", () => {
  const questions = toDecisionsQuestions({
    precisa_web: {
      type: "noul",
      instructions: "Precisa de dados atuais?",
      criteria: { true_description: "Sim, fatos recentes.", false_description: "Não, conhecimento geral." },
    },
    complexidade: { type: "score", criteria: ["Baixa", "Alta"] },
  });

  assert.deepEqual(questions.precisa_web.criteria, {
    true: "Sim, fatos recentes.",
    false: "Não, conhecimento geral.",
  });
  assert.deepEqual(questions.complexidade.criteria, ["Baixa", "Alta"]);
});

test("orders candidates: primary, fallbacks, no repeats and no empties", () => {
  assert.deepEqual(decisionCandidates("acme/principal", ["acme/reserva", "acme/principal", ""]), [
    "acme/principal",
    "acme/reserva",
  ]);
});

test("only tries the next model on retryable errors", () => {
  for (const status of [400, 402, 403, 404, 408, 409, 413, 422, 429, 500, 503]) {
    assert.equal(isRetryableDecisionStatus(status), true, `status ${status} deveria ser retentável`);
  }
  for (const status of [401, 418, 200, undefined]) {
    assert.equal(isRetryableDecisionStatus(status), false, `status ${status} não deveria ser retentável`);
  }
});

// ===== Service contracts (fetch/storage mocked, no real key) =====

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

function configure({ openRouterKey = "", decisions, routing } = {}) {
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
        decisions: decisions || { model: "", fallbacks: [] },
      },
      routing,
    }),
  );
}

const decisionsCalls = () => calls.filter((call) => call.url.endsWith("/decisions"));
const catalogCalls = () => calls.filter((call) => call.url.includes("/models?output_modalities=decisions"));

const decModel = (id, { inputs = ["text"] } = {}) => ({
  id,
  name: id,
  description: id,
  contextLength: 128000,
  inputModalities: inputs,
  outputModalities: ["decisions"],
  supportedParameters: [],
  pricing: {},
  speech: null,
});

const decCatalogModel = (id, { inputs = ["text"] } = {}) => ({
  id,
  name: id,
  description: id,
  context_length: 128000,
  architecture: { input_modalities: inputs, output_modalities: ["decisions"] },
  supported_parameters: [],
  pricing: { prompt: "0", completion: "0" },
});

const answersBody = (model) => ({
  model,
  answers: { intent: { choice: "document", confidence: 0.9 }, complexity: { score: 2, confidence: 0.8 } },
});

test.beforeEach(() => {
  calls = [];
});

const mediaState = [
  "Resuma",
  { type: "image_url", image_url: { url: `data:image/png;base64,${PNG_BASE64}` } },
];

// This test comes first: before any successful fetch, the catalog cache is still empty.
test("state with media and an unavailable catalog tries only the primary, without unverified fallbacks", async () => {
  configure({ openRouterKey: "sk-test", decisions: { model: "dec/a", fallbacks: ["dec/b"] } });
  installFetch((call) => {
    if (call.url.includes("/models?output_modalities=decisions")) return jsonResponse({}, 503);
    if (call.body.model === "dec/a") return jsonResponse({ error: { message: "limite" } }, 429);
    return jsonResponse(answersBody("dec/z"));
  });

  const result = await openRouterDecide({
    model: "dec/a",
    fallbacks: ["dec/b"],
    state: mediaState,
    questions: {},
  });

  assert.equal(result, null, "a recoverable failure falls back to the local rules");
  assert.deepEqual(
    decisionsCalls().map((call) => call.body.model),
    ["dec/a"],
  );
});

test("success returns the answers and the effective model from the response", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/models?output_modalities=decisions")) {
      return jsonResponse({ data: [decCatalogModel("dec/a"), decCatalogModel("dec/b")] });
    }
    return jsonResponse(answersBody("dec/efetivo"));
  });

  const result = await openRouterDecisions({ model: "dec/a", state: "texto", questions: {} });

  assert.deepEqual(result.answers, answersBody("dec/efetivo").answers);
  assert.equal(result.model, "dec/efetivo");
  assert.equal(decisionsCalls()[0].url, "https://openrouter.ai/api/v1/decisions");
  assert.equal(decisionsCalls()[0].body.model, "dec/a");
  assert.equal(decisionsCalls()[0].body.state, "texto");
  assert.equal(decisionsCalls()[0].options.headers.Authorization, "Bearer sk-test");
});

test("state with media filters out candidates without the modalities before any POST", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "dec/a") return jsonResponse({ error: { message: "limite" } }, 429);
    return jsonResponse(answersBody("dec/multi"));
  });

  const result = await openRouterDecide({
    model: "dec/a",
    fallbacks: ["dec/texto", "dec/multi"],
    state: mediaState,
    questions: {},
    catalog: [decModel("dec/a", { inputs: ["text", "image", "file"] }), decModel("dec/texto"), decModel("dec/multi", { inputs: ["text", "image", "file", "audio"] })],
  });

  assert.equal(result.model, "dec/multi");
  assert.deepEqual(
    decisionsCalls().map((call) => call.body.model),
    ["dec/a", "dec/multi"],
  );
  // No upload leaked to the incompatible candidate.
  for (const call of decisionsCalls()) {
    assert.notEqual(call.body.model, "dec/texto");
  }
});

test("a saved model missing from the loaded catalog produces an explicit error before the POST", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/models?output_modalities=decisions")) {
      return jsonResponse({ data: [decCatalogModel("dec/outra")] });
    }
    return jsonResponse(answersBody("dec/x"));
  });

  await assert.rejects(
    () => openRouterDecisions({ model: "dec/sumido", state: mediaState, questions: {} }),
    /dec\/sumido.*catálogo|catálogo.*dec\/sumido/i,
  );
  assert.equal(decisionsCalls().length, 0);
});

test("plain text proceeds with the configured candidates even without a catalog", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/models?output_modalities=decisions")) return jsonResponse({}, 503);
    return jsonResponse(answersBody("dec/a"));
  });

  const result = await openRouterDecide({
    model: "dec/a",
    fallbacks: [],
    state: "texto puro",
    questions: {},
  });

  assert.equal(result.model, "dec/a");
  assert.equal(catalogCalls().length, 0);
  assert.equal(decisionsCalls().length, 1);
});

test("429 and the other retryable statuses try the next one; total failure returns null", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "dec/a") return jsonResponse({ error: { message: "limite" } }, 429);
    if (call.body.model === "dec/b") return jsonResponse({ error: { message: "servidor" } }, 500);
    return jsonResponse(answersBody("dec/c"));
  });

  const serviceResult = await openRouterDecisions({
    model: "dec/a",
    fallbacks: ["dec/b", "dec/c"],
    state: "texto",
    questions: {},
  });
  assert.equal(serviceResult.model, "dec/c");

  calls = [];
  installFetch(() => jsonResponse({ error: { message: "limite" } }, 429));
  const nullResult = await openRouterDecide({ model: "dec/a", fallbacks: ["dec/b"], state: "texto", questions: {} });
  assert.equal(nullResult, null);
  assert.equal(decisionsCalls().length, 2);
});

test("401 and cancellation propagate without another attempt and without becoming null", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/models?output_modalities=decisions")) {
      return jsonResponse({ data: [decCatalogModel("dec/a"), decCatalogModel("dec/b")] });
    }
    return jsonResponse({ error: { message: "unauthorized" } }, 401);
  });

  await assert.rejects(
    () => openRouterDecisions({ model: "dec/a", fallbacks: ["dec/b"], state: "texto", questions: {} }),
    (error) => error.status === 401,
  );
  await assert.rejects(
    () => openRouterDecide({ model: "dec/a", fallbacks: ["dec/b"], state: "texto", questions: {} }),
    (error) => error.status === 401,
  );
  assert.equal(decisionsCalls().length, 2, "401 does not try the next model (1 per call)");

  const abort = new Error("cancelado");
  abort.name = "AbortError";
  calls = [];
  installFetch(() => {
    throw abort;
  });
  await assert.rejects(
    () => openRouterDecide({ model: "dec/a", state: "texto", questions: {} }),
    (error) => error === abort,
  );
  assert.equal(decisionsCalls().length, 1);
});

test("provider preserves routing and never sends require_parameters or max_price; key only in the header", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/models?output_modalities=decisions")) {
      return jsonResponse({ data: [decCatalogModel("dec/a")] });
    }
    return jsonResponse(answersBody("dec/a"));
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
  await openRouterDecisions({ model: "dec/a", state: "texto", questions: {}, routing });

  assert.deepEqual(decisionsCalls()[0].body.provider, {
    allow_fallbacks: false,
    order: ["openai"],
    only: ["openai"],
    ignore: ["azure"],
    data_collection: "deny",
    zdr: true,
  });
  assert.equal(decisionsCalls()[0].body.provider.require_parameters, undefined);
  assert.equal(decisionsCalls()[0].body.provider.max_price, undefined);
  assert.ok(!decisionsCalls()[0].url.includes("sk-test"));
});

test("without an OpenRouter key or a model, the Gemini endpoint and the failure behavior remain", async () => {
  const geminiDecision = () =>
    jsonResponse({
      answers: { intent: { choice: "chat", confidence: 0.7 }, complexity: { score: 1, confidence: 0.6 } },
    });

  configure();
  installFetch((call) => {
    if (call.url.includes("generativelanguage.googleapis.com")) return geminiDecision();
    throw new Error("fetch inesperado");
  });
  let result = await callGeminiDecisionsAPI({ prompt: "Olá" });

  assert.equal(result.intent, "chat");
  assert.ok(calls.every((call) => call.url.includes("generativelanguage.googleapis.com/v1beta/decisions")));
  assert.ok(!calls.some((call) => call.url.includes("openrouter.ai")));
  assert.equal(calls[0].body.questions.needs_live_web.criteria.true_description !== undefined, true, "questions stay in the Gemini format");
  assert.equal(calls[0].body.model, "gemini-decision-1");

  // With a key, but without a decisions model: the same Gemini path.
  configure({ openRouterKey: "sk-test", decisions: { model: "", fallbacks: [] } });
  installFetch((call) => {
    if (call.url.includes("generativelanguage.googleapis.com")) return geminiDecision();
    throw new Error("fetch inesperado");
  });
  result = await callGeminiDecisionsAPI({ prompt: "Olá" });

  assert.equal(result.intent, "chat");
  assert.ok(!calls.some((call) => call.url.includes("openrouter.ai")));

  // An unavailable Gemini keeps returning null (local rules).
  calls = [];
  installFetch(() => jsonResponse({ error: "indisponível" }, 503));
  result = await callGeminiDecisionsAPI({ prompt: "Olá" });
  assert.equal(result, null);
});

test("with a key the call uses OpenRouter and the badge includes the effective model", async () => {
  configure({
    openRouterKey: "sk-test",
    decisions: { model: "dec/a", fallbacks: ["dec/b"] },
  });
  installFetch((call) => {
    if (call.body.model === "dec/a") return jsonResponse({ error: { message: "limite" } }, 429);
    return jsonResponse(answersBody("dec/efetivo"));
  });

  const result = await callGeminiDecisionsAPI({ prompt: "Escreva um poema" });

  assert.equal(result.intent, "document");
  assert.equal(result.complexityScore, 2);
  assert.match(result.summaryBadge, /dec\/efetivo/);
  assert.deepEqual(
    decisionsCalls().map((call) => call.body.model),
    ["dec/a", "dec/b"],
  );
  assert.ok(calls.every((call) => !call.url.includes("generativelanguage.googleapis.com")));
});

test("a recoverable OpenRouter failure returns null without a silent upload to Gemini", async () => {
  configure({
    openRouterKey: "sk-test",
    decisions: { model: "dec/a", fallbacks: ["dec/b"] },
  });
  installFetch(() => jsonResponse({ error: { message: "limite" } }, 429));

  const result = await callGeminiDecisionsAPI({ prompt: "Analise este anexo" });

  assert.equal(result, null, "the App's local rules take over from the null");
  assert.ok(decisionsCalls().length >= 1, "OpenRouter tried the candidates");
  assert.ok(
    !calls.some((call) => call.url.includes("generativelanguage.googleapis.com")),
    "no silent fallback with an upload to Gemini",
  );
});
