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

const {
  toOpenRouterBody,
  fromOpenRouter,
  openRouterGenerate,
  openRouterImage,
  openRouterSpeech,
  openRouterDecisions,
  pcmToWav,
} = await import("./openrouter.js");
const { callGeminiTextAPI, callGeminiStructuredCanvasAction, openRouterFailureMessage } = await import("./gemini.js");
const { makeCoverageCheck } = await import("./deepResearchCoverage.js");

const textPayload = () => ({
  contents: [{ role: "user", parts: [{ text: "Olá" }] }],
});

const attachmentPayload = (mimeType) => ({
  contents: [
    {
      role: "user",
      parts: [
        { inlineData: { mimeType, data: "Zml4dHVyZQ==" } },
        { text: "Analise o anexo" },
      ],
    },
  ],
});

const catalogModel = (id, { inputs = ["text"], outputs = ["text"], params = [] } = {}) => ({
  id,
  name: id,
  description: id,
  contextLength: 128000,
  inputModalities: inputs,
  outputModalities: outputs,
  supportedParameters: params,
  pricing: {},
  speech: null,
});

const rawCatalogModel = (id, { inputs = ["text"], outputs = ["text"], params = [] } = {}) => ({
  id,
  name: id,
  description: id,
  context_length: 128000,
  architecture: { input_modalities: inputs, output_modalities: outputs },
  supported_parameters: params,
  pricing: { prompt: "0.000001", completion: "0.000002" },
});

const integrationCatalog = [
  rawCatalogModel("acme/chat", {
    inputs: ["text", "image", "file", "audio"],
    params: ["tools", "structured_outputs"],
  }),
  rawCatalogModel("acme/chat-text"),
  rawCatalogModel("acme/chat-multimodal", {
    inputs: ["text", "image", "document", "audio"],
    params: ["tools"],
  }),
  rawCatalogModel("acme/canvas", { params: ["structured_outputs"] }),
  rawCatalogModel("acme/canvas-no-schema"),
  rawCatalogModel("acme/canvas-fallback", { params: ["structured_outputs"] }),
];

let calls;

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function openRouterResponse(text = "resposta", model = "acme/effective") {
  return {
    id: "gen-test",
    provider: "acme",
    model,
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: text },
      },
    ],
  };
}

function geminiResponse(text = "resposta") {
  return { candidates: [{ content: { parts: [{ text }] } }] };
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

function configure({ openRouterKey = "", chat, canvas, routing } = {}) {
  storage.clear();
  storage.set("espaco-branco:gemini-api-key", "gemini-test");
  if (openRouterKey) { storage.set(OR_KEY, openRouterKey); storage.set("espaco-branco:active-provider", "openrouter"); }
  storage.set(
    PREFS_KEY,
    JSON.stringify({
      functions: {
        chat: chat || { model: "openrouter/auto", fallbacks: [] },
        canvas: canvas || { model: "openrouter/auto", fallbacks: [] },
      },
      routing,
    }),
  );
}

const chatCalls = () => calls.filter((call) => call.url.endsWith("/chat/completions"));

test.beforeEach(() => {
  calls = [];
  configure();
  installFetch(() => {
    throw new Error("fetch inesperado");
  });
});

test("keeps the text, image, voice and Decisions exports consumed by Gemini", () => {
  for (const fn of [
    toOpenRouterBody,
    fromOpenRouter,
    openRouterGenerate,
    openRouterImage,
    openRouterSpeech,
    openRouterDecisions,
    pcmToWav,
  ]) {
    assert.equal(typeof fn, "function");
  }
});

test("builds model/models without duplicates and with at most three fallbacks", () => {
  const withoutFallbacks = toOpenRouterBody(textPayload(), "principal");
  assert.equal(withoutFallbacks.model, "principal");
  assert.equal(withoutFallbacks.models, undefined);

  const body = toOpenRouterBody(textPayload(), "principal", {
    fallbacks: ["principal", "fallback-1", "fallback-1", "fallback-2", "fallback-3", "fallback-4"],
  });
  assert.equal(body.model, "principal");
  assert.deepEqual(body.models, ["principal", "fallback-1", "fallback-2", "fallback-3"]);
});

test("provider follows routing and order suppresses sort in Chat Completions", () => {
  const body = toOpenRouterBody(textPayload(), "principal", {
    fallbacks: ["fallback"],
    routing: {
      sort: "price",
      partition: "none",
      order: ["openai", "azure"],
      only: ["openai"],
      ignore: ["azure"],
      allowFallbacks: false,
      requireParameters: true,
      dataCollection: "deny",
      zdr: true,
      maxPrice: { prompt: "0.5", completion: "1.5", image: "", request: "2" },
    },
  });
  assert.deepEqual(body.provider, {
    order: ["openai", "azure"],
    only: ["openai"],
    ignore: ["azure"],
    allow_fallbacks: false,
    require_parameters: true,
    data_collection: "deny",
    zdr: true,
    max_price: { prompt: 0.5, completion: 1.5, request: 2 },
  });
  assert.equal(body.provider.sort, undefined);
});

test("google_search becomes a single Exa server tool and stays alongside the function tools", () => {
  const body = toOpenRouterBody(
    {
      ...textPayload(),
      tools: [
        {
          functionDeclarations: [
            { name: "read_doc", description: "Lê documento", parameters: { type: "OBJECT" } },
          ],
        },
        { google_search: {} },
        { google_search: {} },
      ],
    },
    "principal",
  );

  assert.deepEqual(body.tools, [
    {
      type: "function",
      function: { name: "read_doc", description: "Lê documento", parameters: { type: "object" } },
    },
    {
      type: "openrouter:web_search",
      parameters: { engine: "exa", max_uses: 3, max_results: 5 },
    },
  ]);
  assert.equal(body.plugins, undefined);
});

test("fromOpenRouter preserves the effective model, function calls and citations in the Gemini contract", () => {
  const message = {
    role: "assistant",
    content: "Olá mundo",
    reasoning: "pensamento",
    tool_calls: [
      { id: "call-1", type: "function", function: { name: "read_doc", arguments: '{"id":7}' } },
    ],
    annotations: [
      { type: "url_citation", url_citation: { url: "https://example.com/fonte", title: "Fonte", end_index: 3 } },
    ],
  };
  const result = fromOpenRouter({ model: "acme/effective", choices: [{ message }] });

  assert.equal(result.model, "acme/effective");
  const parts = result.candidates[0].content.parts;
  assert.deepEqual(parts[0], { thought: true, text: "pensamento", openrouterMessage: message });
  assert.deepEqual(parts[2], { functionCall: { name: "read_doc", args: { id: 7 } } });
  assert.deepEqual(result.candidates[0].groundingMetadata, {
    groundingChunks: [{ web: { uri: "https://example.com/fonte", title: "Fonte" } }],
    groundingSupports: [{ segment: { endIndex: 4 }, groundingChunkIndices: [0] }],
  });
});

test("without a catalog for a special attachment, uses only the primary and warns that compatibility is unconfirmed", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/models?")) return jsonResponse({}, 503);
    return jsonResponse(openRouterResponse());
  });
  const steps = [];

  const response = await openRouterGenerate(attachmentPayload("image/png"), "principal", undefined, {
    fallbacks: ["fallback-1", "fallback-2"],
    onAgentStep: (step) => steps.push(step),
  });

  assert.equal(response.status, 200);
  assert.ok(calls.some((c) => c.url === "https://openrouter.ai/api/v1/models?output_modalities=all"));
  assert.equal(calls[0].options.headers.Authorization, "Bearer sk-test");
  assert.equal(chatCalls().length, 1);
  assert.equal(chatCalls()[0].body.model, "principal");
  assert.equal(chatCalls()[0].body.models, undefined);
  assert.ok(steps.some((step) => /compatibility not confirmed/i.test(step.label)));
});

test("Canvas without a catalog uses only the primary and returns the warning without an external callback", async () => {
  configure({
    openRouterKey: "sk-test",
    canvas: { model: "acme/canvas", fallbacks: ["acme/canvas-fallback"] },
  });
  installFetch((call) => {
    if (call.url.includes("/models?")) return jsonResponse({}, 503);
    return jsonResponse(openRouterResponse('{"title":"T","content":"C","summaryOfChanges":"S"}', "acme/canvas"));
  });

  const result = await callGeminiStructuredCanvasAction({ title: "A", content: "B", actionInstruction: "Revise" });

  assert.equal(result.title, "T");
  assert.ok(result.compatibilityWarning, "o contrato retornado deve expor o aviso");
  assert.match(result.compatibilityWarning, /compatibility not confirmed/i);
  assert.ok(calls.some((c) => c.url === "https://openrouter.ai/api/v1/models?output_modalities=all"));
  assert.equal(chatCalls().length, 1);
  assert.equal(chatCalls()[0].body.model, "acme/canvas");
  assert.equal(chatCalls()[0].body.models, undefined);
});

test("image filter removes primary and fallbacks without image modality before the POST", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(openRouterResponse()));

  await openRouterGenerate(attachmentPayload("image/png"), "text-only", undefined, {
    fallbacks: ["image-ready", "text-fallback", "image-fallback"],
    catalog: [
      catalogModel("text-only"),
      catalogModel("image-ready", { inputs: ["text", "image"] }),
      catalogModel("text-fallback"),
      catalogModel("image-fallback", { inputs: ["text", "image"] }),
    ],
  });

  assert.equal(chatCalls().length, 1);
  assert.equal(chatCalls()[0].body.model, "image-ready");
  assert.equal(chatCalls()[0].body.model, "image-ready");
  assert.equal(chatCalls()[0].body.models, undefined);
  assert.equal(chatCalls()[0].body.messages.at(-1).content[0].type, "image_url");
});

test("the text of a PDF carries the name of the file it came from", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(openRouterResponse()));
  const payload = attachmentPayload("application/pdf");
  payload.contents[0].parts[0].inlineData.displayName = "contrato.pdf";

  await openRouterGenerate(payload, "m", undefined, { catalog: [catalogModel("m")] });

  assert.match(chatCalls()[0].body.messages.at(-1).content[0].text, /"contrato\.pdf"/);
});

test("PDF is sent as text, so any text model can take it (no file part)", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(openRouterResponse()));

  await openRouterGenerate(attachmentPayload("application/pdf"), "image-only", undefined, {
    fallbacks: ["document-ready"],
    catalog: [
      catalogModel("image-only", { inputs: ["text", "image"] }),
      catalogModel("document-ready", { inputs: ["text", "document"] }),
    ],
  });

  assert.equal(chatCalls()[0].body.model, "image-only");
  const last = chatCalls()[0].body.messages.at(-1).content;
  assert.ok(last.every((part) => part.type === "text"));
});

test("audio requires audio modality before sending input_audio", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(openRouterResponse()));

  await openRouterGenerate(attachmentPayload("audio/mpeg"), "text-only", undefined, {
    fallbacks: ["audio-ready", "image-ready"],
    catalog: [
      catalogModel("text-only"),
      catalogModel("audio-ready", { inputs: ["text", "audio"] }),
      catalogModel("image-ready", { inputs: ["text", "image"] }),
    ],
  });

  assert.equal(chatCalls()[0].body.model, "audio-ready");
  assert.equal(chatCalls()[0].body.models, undefined);
  assert.deepEqual(chatCalls()[0].body.messages.at(-1).content[0], {
    type: "input_audio",
    input_audio: { data: "Zml4dHVyZQ==", format: "mp3" },
  });
});

test("with no compatible model, does not send an attachment to an incompatible candidate", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(openRouterResponse()));

  await assert.rejects(
    () =>
      openRouterGenerate(attachmentPayload("image/png"), "text-only", undefined, {
        fallbacks: ["also-text"],
        catalog: [catalogModel("text-only"), catalogModel("also-text")],
      }),
    /compatible/i,
  );
  assert.equal(chatCalls().length, 0);
});

test("Gemini without an OpenRouter key keeps URLs, body and chat fallback", async () => {
  configure();
  let attempt = 0;
  installFetch(() => {
    attempt += 1;
    return attempt === 1 ? jsonResponse({ error: "indisponível" }, 403) : jsonResponse(geminiResponse("via Gemini"));
  });

  const result = await callGeminiTextAPI({ prompt: "Olá", modelChoice: "Flash" });

  assert.equal(result.text, "via Gemini");
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
    ],
  );
  assert.equal(calls[0].body.model, undefined);
  assert.equal(calls[0].body.models, undefined);
  assert.equal(calls[0].body.provider, undefined);
  assert.equal(calls[0].body.contents.at(-1).parts[0].text, "Olá");
});

test("Gemini without an OpenRouter key keeps the fallback and Canvas schema", async () => {
  configure();
  let attempt = 0;
  installFetch(() => {
    attempt += 1;
    return attempt === 1
      ? jsonResponse({ error: "indisponível" }, 404)
      : jsonResponse(geminiResponse('{"title":"T","content":"C","summaryOfChanges":"S"}'));
  });

  const result = await callGeminiStructuredCanvasAction({ title: "A", content: "B", actionInstruction: "Revise" });

  assert.deepEqual(result, { title: "T", content: "C", summaryOfChanges: "S" });
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
    ],
  );
  assert.equal(calls[0].body.generationConfig.responseMimeType, "application/json");
  assert.equal(calls[0].body.generationConfig.responseSchema.type, "OBJECT");
  assert.equal(calls[0].body.provider, undefined);
});

test("Chat uses chat prefs and replaces the label with the response's effective model", async () => {
  configure({
    openRouterKey: "sk-test",
    chat: { model: "acme/chat", fallbacks: ["acme/chat-multimodal"] },
    canvas: { model: "acme/canvas", fallbacks: [] },
  });
  installFetch(() => jsonResponse(openRouterResponse("via OpenRouter", "acme/served-model")));
  const steps = [];

  const result = await callGeminiTextAPI({
    prompt: "Olá",
    modelChoice: "Flash",
    onAgentStep: (step) => steps.push(step),
  });

  assert.equal(calls.length, 1);
  assert.equal(chatCalls()[0].body.model, "acme/chat");
  assert.equal(chatCalls()[0].body.model, "acme/chat");
  assert.equal(chatCalls()[0].body.models, undefined);
  assert.match(steps[0].label, /OpenRouter · acme\/chat/);
  assert.match(result.resolvedLabel, /^OpenRouter · acme\/served-model/);
  assert.doesNotMatch(result.resolvedLabel, /reserva|acme\/chat-multimodal/);
  assert.ok(steps.slice(1).some((step) => /OpenRouter · acme\/served-model/.test(step.label)));
});

test("a note of the app goes with the message and does not turn reasoning on", async () => {
  configure({
    openRouterKey: "sk-test",
    chat: { model: "acme/chat", fallbacks: ["acme/chat-multimodal"] },
    canvas: { model: "acme/canvas", fallbacks: [] },
  });
  installFetch(() => jsonResponse(openRouterResponse("via OpenRouter", "acme/served-model")));
  const steps = [];

  await callGeminiTextAPI({
    prompt: "Qual o total?",
    promptNote: "Cite a fonte. ".repeat(40),
    onAgentStep: (step) => steps.push(step),
  });

  assert.match(JSON.stringify(chatCalls()[0].body.messages.at(-1)), /Qual o total\?.*Cite a fonte/);
  assert.doesNotMatch(steps[0].label, /thinking/);
});

test("a basic turn sends no reasoning to OpenRouter, a task turn sends it", async () => {
  configure({
    openRouterKey: "sk-test",
    chat: { model: "acme/chat", fallbacks: [] },
    canvas: { model: "acme/canvas", fallbacks: [] },
  });
  installFetch(() => jsonResponse(openRouterResponse("ok", "acme/chat")));

  await callGeminiTextAPI({ prompt: "Oi, tudo bem?" });
  assert.equal(chatCalls()[0].body.reasoning, undefined);

  await callGeminiTextAPI({ prompt: "Analise os riscos deste plano de expansão em detalhe" });
  assert.ok(chatCalls()[1].body.reasoning?.effort);
  assert.notEqual(chatCalls()[1].body.reasoning.effort, "minimal");
});

test("Canvas uses the all catalog, filters structured_outputs and reuses its cache", async () => {
  configure({
    openRouterKey: "sk-test",
    chat: { model: "acme/chat", fallbacks: [] },
    canvas: { model: "acme/canvas", fallbacks: ["acme/canvas-no-schema", "acme/canvas-fallback"] },
  });
  installFetch((call) => {
    if (call.url.includes("/models?")) return jsonResponse({ data: integrationCatalog });
    return jsonResponse(openRouterResponse('{"title":"T","content":"C","summaryOfChanges":"S"}', "acme/canvas-effective"));
  });

  const first = await callGeminiStructuredCanvasAction({ title: "A", content: "B", actionInstruction: "Revise" });
  const second = await callGeminiStructuredCanvasAction({ title: "A", content: "B", actionInstruction: "Revise" });

  assert.deepEqual(first, { title: "T", content: "C", summaryOfChanges: "S" });
  assert.deepEqual(second, first);
  const discoveries = calls.filter((call) => call.url.includes("/models?") && call.url.includes("output_modalities=all"));
  assert.equal(discoveries.length, 1, "o segundo pedido deve reutilizar o cache all");
  assert.equal(discoveries[0].url, "https://openrouter.ai/api/v1/models?output_modalities=all");
  assert.equal(chatCalls().length, 2);
  for (const call of chatCalls()) {
    assert.equal(call.body.model, "acme/canvas");
    assert.equal(call.body.model, "acme/canvas");
  assert.equal(call.body.models, undefined);
    assert.equal(call.body.response_format.type, "json_schema");
  }
});

test("saved Canvas model missing from the catalog fails before any POST", async () => {
  configure({
    openRouterKey: "sk-test",
    canvas: { model: "acme/missing", fallbacks: ["acme/canvas-fallback"] },
  });
  installFetch((call) => {
    if (call.url.includes("/models?")) return jsonResponse({ data: integrationCatalog });
    return jsonResponse(openRouterResponse());
  });

  await assert.rejects(
    () => callGeminiStructuredCanvasAction({ title: "A", content: "B", actionInstruction: "Revise" }),
    /acme\/missing.*catalog|catalog.*acme\/missing/i,
  );
  assert.equal(chatCalls().length, 0);
});

test("Chat with attachment filters primary and fallbacks before sending the reference", async () => {
  configure({
    openRouterKey: "sk-test",
    chat: { model: "acme/chat-text", fallbacks: ["acme/chat", "acme/chat-multimodal"] },
  });
  installFetch((call) => {
    if (call.url.includes("/models?")) return jsonResponse({ data: integrationCatalog });
    return jsonResponse(openRouterResponse("analisado", "acme/served-multimodal"));
  });
  const file = {
    name: "imagem.png",
    size: 8,
    type: "image/png",
    arrayBuffer: async () => new TextEncoder().encode("fixture").buffer,
  };

  await callGeminiTextAPI({
    prompt: "Leia a imagem",
    files: [file],
    onAgentStep: () => {},
  });

  assert.equal(chatCalls().length, 1);
  assert.equal(chatCalls()[0].body.model, "acme/chat");
  assert.equal(chatCalls()[0].body.model, "acme/chat");
  assert.equal(chatCalls()[0].body.models, undefined);
  assert.ok(
    chatCalls()[0].body.messages.some((message) =>
      Array.isArray(message.content) && message.content.some((part) => part.type === "image_url"),
    ),
  );
});

for (const status of [400, 429, 503]) {
  test(`error ${status} encoded in HTTP 200 tries the next compatible candidate`, async () => {
    configure({ openRouterKey: "sk-test" });
    installFetch((call) => {
      if (call.body.model === "principal") {
        return jsonResponse({ error: { code: status, message: `falha ${status}` } });
      }
      return jsonResponse(openRouterResponse("recuperado", "fallback"));
    });

    const response = await openRouterGenerate(textPayload(), "principal", undefined, {
      fallbacks: ["fallback"],
    });
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.candidates[0].content.parts[0].text, "recuperado");
    assert.equal(chatCalls()[0].body.model, "principal");
  assert.equal(chatCalls()[0].body.models, undefined);
    if (status === 400) {
      // A 400 with `models` retries the primary alone before moving to the fallback.
      assert.equal(chatCalls().length, 3);
      assert.equal(chatCalls()[1].body.model, "principal");
      assert.equal(chatCalls()[1].body.models, undefined);
      assert.equal(chatCalls()[2].body.model, "fallback");
    } else {
      assert.equal(chatCalls().length, 2);
      assert.equal(chatCalls()[1].body.model, "fallback");
    }
    assert.equal(chatCalls().at(-1).body.models, undefined);
  });
}

test("a 400 that goes away when the primary is retried without reasoning does not move to the fallback", async () => {
  configure({ openRouterKey: "sk-test" });
  let first = true;
  installFetch(() => {
    if (first) {
      first = false;
      return jsonResponse({ error: { code: 400, message: "forma do corpo" } });
    }
    return jsonResponse(openRouterResponse("principal ok", "principal"));
  });

  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["fallback"],
  });
  const data = await response.json();

  assert.equal(data.candidates[0].content.parts[0].text, "principal ok");
  assert.equal(chatCalls().length, 2);
  assert.equal(chatCalls()[1].body.model, "principal");
});

test("429 on all candidates returns the last error and does not retry the primary twice", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => jsonResponse({ error: { code: 429, message: `limite em ${call.body.model}` } }));

  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["fallback"],
  });
  assert.equal(response.status, 429);
  assert.equal(chatCalls().length, 2);
});

test("when all encoded errors fail, the consumer receives the last real error", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) =>
    jsonResponse({ error: { code: 429, message: `limite em ${call.body.model}` } }),
  );

  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["fallback"],
  });

  assert.equal(response.status, 429);
  assert.equal(chatCalls().length, 2);
  assert.deepEqual(await response.json(), { error: { code: 429, message: "limite em fallback" } });
});

test("401 encoded in HTTP 200 does not try a fallback or become a success", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse({ error: { code: 401, message: "unauthorized" } }));

  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["fallback"],
  });

  assert.equal(response.status, 401);
  assert.equal(chatCalls().length, 1);
  assert.deepEqual(await response.json(), { error: { code: 401, message: "unauthorized" } });
});

test("401 does not trigger a retry in the client", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse({ error: { message: "unauthorized" } }, 401));

  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["fallback"],
  });

  assert.equal(response.status, 401);
  assert.equal(chatCalls().length, 1);
});

test("cancellation does not trigger a retry in the client", async () => {
  configure({ openRouterKey: "sk-test" });
  const abort = new Error("cancelado");
  abort.name = "AbortError";
  installFetch(() => {
    throw abort;
  });

  await assert.rejects(
    () => openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["fallback"] }),
    (error) => error === abort,
  );
  assert.equal(chatCalls().length, 1);
});

test("400 with reasoning retries the same model without reasoning or require_parameters", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.reasoning) return jsonResponse({ error: { message: "reasoning não suportado" } }, 400);
    return jsonResponse(openRouterResponse("sem reasoning", "principal"));
  });
  const payload = { ...textPayload(), generationConfig: { thinkingConfig: { thinkingLevel: "HIGH" } } };

  const response = await openRouterGenerate(payload, "principal", undefined, {
    routing: { ...DEFAULT_ROUTING_FOR_TEST, requireParameters: true },
  });
  const data = await response.json();

  assert.equal(data.candidates[0].content.parts[0].text, "sem reasoning");
  assert.equal(chatCalls().length, 2);
  assert.equal(chatCalls()[0].body.reasoning.effort, "high");
  assert.equal(chatCalls()[1].body.reasoning, undefined);
  assert.equal(chatCalls()[1].body.provider?.require_parameters, undefined);
});

test("final 429 puts the last model in the header and the message names it", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => jsonResponse({ error: { code: 429, message: `limite em ${call.body.model}` } }, 429));

  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["fallback"] });

  assert.equal(response.status, 429);
  assert.equal(response.headers.get("x-openrouter-model"), "fallback");
  assert.match(await openRouterFailureMessage(response), /429\)? ?no modelo fallback|modelo fallback/);
});

test("short Retry-After waits before the next candidate", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "principal") {
      return new Response(JSON.stringify({ error: { message: "limite" } }), {
        status: 429,
        headers: { "Content-Type": "application/json", "retry-after": "1" },
      });
    }
    return jsonResponse(openRouterResponse("ok", "fallback"));
  });
  const started = Date.now();
  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["fallback"] });
  assert.equal((await response.json()).candidates[0].content.parts[0].text, "ok");
  assert.ok(Date.now() - started >= 900, "deveria esperar cerca de 1 s");
});

const DEFAULT_ROUTING_FOR_TEST = { sort: null, partition: "model", order: [], only: [], ignore: [], allowFallbacks: true, requireParameters: false, dataCollection: "allow", zdr: false, maxPrice: { prompt: "", completion: "", image: "", request: "" } };

const systemPayload = () => ({ ...textPayload(), systemInstruction: { parts: [{ text: "REGRAS DO SISTEMA" }] } });

test("Gemma (:free) receives the system instruction in the user turn, without a system role", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.messages.some((m) => m.role === "system")) {
      return jsonResponse({ error: { message: "Developer instruction is not enabled for models/gemma" } }, 400);
    }
    return jsonResponse(openRouterResponse("ok gemma", "google/gemma-4-26b-a4b-it:free"));
  });

  const response = await openRouterGenerate(systemPayload(), "google/gemma-4-26b-a4b-it:free", undefined, {});
  assert.equal((await response.json()).candidates[0].content.parts[0].text, "ok gemma");
  assert.equal(chatCalls().length, 1);
  const user = chatCalls()[0].body.messages.find((m) => m.role === "user");
  assert.match(JSON.stringify(user.content), /REGRAS DO SISTEMA/);
});

test("a 400 citing a system instruction retries without a system role and with the text in the user turn", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.messages.some((m) => m.role === "system")) {
      return jsonResponse({ error: { message: "Developer instruction is not enabled for this model" } }, 400);
    }
    return jsonResponse(openRouterResponse("ok sem system", "acme/modelo"));
  });

  const response = await openRouterGenerate(systemPayload(), "acme/modelo", undefined, {});
  assert.equal((await response.json()).candidates[0].content.parts[0].text, "ok sem system");
  assert.equal(chatCalls().length, 2);
  assert.equal(chatCalls()[1].body.messages.some((m) => m.role === "system"), false);
  assert.match(JSON.stringify(chatCalls()[1].body.messages.find((m) => m.role === "user").content), /REGRAS DO SISTEMA/);
});

test("list [primary, f1, f2]: 429 and 503 go through the order, each attempt appears in the trace and there is no double attempt", async () => {
  configure({ openRouterKey: "sk-test" });
  const status = { principal: 429, f1: 503, f2: 200 };
  installFetch((call) => {
    const code = status[call.body.model];
    if (code === 200) return jsonResponse(openRouterResponse("de f2", "f2"));
    return jsonResponse({ error: { code, message: `falha ${code}` } });
  });
  const routes = [];
  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["f1", "f2"],
    onRoute: (label) => routes.push(label),
  });
  assert.equal((await response.json()).candidates[0].content.parts[0].text, "de f2");
  assert.deepEqual(chatCalls().map((c) => c.body.model), ["principal", "f1", "f2"]);
  assert.ok(chatCalls().every((c) => c.body.models === undefined), "nenhuma requisição usa o campo models");
  assert.equal(routes.length, 2);
  assert.match(routes[0], /Tried principal \(429\), moved to f1/);
  assert.match(routes[1], /Tried f1 \(503\), moved to f2/);
});

test("two 429 in a row stop the chain: the app does not keep hitting the rate limit on the rest of the list", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => jsonResponse({ error: { code: 429, message: `limite em ${call.body.model}` } }));
  const routes = [];
  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["f1", "f2"],
    onRoute: (label) => routes.push(label),
  });
  assert.equal(response.status, 429);
  assert.deepEqual(chatCalls().map((c) => c.body.model), ["principal", "f1"]);
  assert.equal(response.headers.get("x-openrouter-model"), "f1");
  assert.match(routes.at(-1), /Tried f1 \(429\), there are no more models in the list/);
  assert.match(await response.text(), /limite em f1/);
});

test("a single 429 still moves on to the next model, which can answer", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "principal") return jsonResponse({ error: { code: 429, message: "limite" } });
    return jsonResponse(openRouterResponse("de f1", "f1"));
  });
  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["f1", "f2"] });
  assert.equal((await response.json()).candidates[0].content.parts[0].text, "de f1");
  assert.deepEqual(chatCalls().map((c) => c.body.model), ["principal", "f1"]);
});

test("network drop on the primary moves to the next model and appears in the trace", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "principal") throw new TypeError("Failed to fetch");
    return jsonResponse(openRouterResponse("de f1", "f1"));
  });
  const routes = [];
  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["f1"],
    onRoute: (label) => routes.push(label),
  });
  assert.equal((await response.json()).candidates[0].content.parts[0].text, "de f1");
  assert.deepEqual(chatCalls().map((c) => c.body.model), ["principal", "f1"]);
  assert.match(routes[0], /Tried principal \(network failure or invalid response\), moved to f1/);
});

test("a non-JSON response moves to the next model", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "principal") return new Response("<html>gateway</html>", { status: 200 });
    return jsonResponse(openRouterResponse("de f1", "f1"));
  });
  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["f1"] });
  assert.equal((await response.json()).candidates[0].content.parts[0].text, "de f1");
  assert.deepEqual(chatCalls().map((c) => c.body.model), ["principal", "f1"]);
});

test("401 still stops and does not try the next model", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse({ error: { message: "unauthorized" } }, 401));
  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["f1"] });
  assert.equal(response.status, 401);
  assert.equal(chatCalls().length, 1);
});

test("Decisions sem roteamento explícito leva as preferências de privacidade salvas", async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ answers: { q1: { noul: 0.9 } } }));
  };
  storage.set(PREFS_KEY, JSON.stringify({ routing: { zdr: true, dataCollection: "deny" } }));
  storage.set(OR_KEY, "sk-or-test");
  try {
    await openRouterDecisions({ model: "google/gemini-decision-2", state: "x", questions: {} }); // preenchimento de coluna
    await makeCoverageCheck({ call: (args) => openRouterDecisions({ ...args, model: "google/gemini-decision-2" }) })({ subquestions: [{ id: "q1", text: "Prazo?", findings: [] }] });
  } finally {
    globalThis.fetch = realFetch;
    storage.delete(PREFS_KEY);
    storage.delete(OR_KEY);
  }
  assert.equal(sent.length, 2);
  for (const body of sent) {
    assert.equal(body.provider?.zdr, true);
    assert.equal(body.provider?.data_collection, "deny");
  }
});
