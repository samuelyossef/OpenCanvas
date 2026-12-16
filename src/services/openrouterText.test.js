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

const mcpPayload = () => ({
  ...attachmentPayload("image/png"),
  tools: [
    {
      functionDeclarations: [
        {
          name: "read_doc",
          description: "Lê um documento",
          parameters: { type: "OBJECT", properties: {} },
        },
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

test("mantém os exports de texto, imagem, voz e Decisions consumidos pelo Gemini", () => {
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

test("monta model/models sem duplicatas e com no máximo três fallbacks", () => {
  const withoutFallbacks = toOpenRouterBody(textPayload(), "principal");
  assert.equal(withoutFallbacks.model, "principal");
  assert.equal(withoutFallbacks.models, undefined);

  const body = toOpenRouterBody(textPayload(), "principal", {
    fallbacks: ["principal", "fallback-1", "fallback-1", "fallback-2", "fallback-3", "fallback-4"],
  });
  assert.equal(body.model, "principal");
  assert.deepEqual(body.models, ["principal", "fallback-1", "fallback-2", "fallback-3"]);
});

test("provider segue o roteamento e order suprime sort no Chat Completions", () => {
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

test("google_search vira uma única server tool Exa e permanece junto das funções MCP", () => {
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

test("fromOpenRouter preserva modelo efetivo, function calls e citações no contrato Gemini", () => {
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

test("sem catálogo para anexo especial usa só o principal e avisa compatibilidade não confirmada", async () => {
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
  assert.ok(steps.some((step) => /compatibilidade não confirmada/i.test(step.label)));
});

test("Canvas sem catálogo usa só o principal e retorna o aviso sem callback externo", async () => {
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
  assert.match(result.compatibilityWarning, /compatibilidade não confirmada/i);
  assert.ok(calls.some((c) => c.url === "https://openrouter.ai/api/v1/models?output_modalities=all"));
  assert.equal(chatCalls().length, 1);
  assert.equal(chatCalls()[0].body.model, "acme/canvas");
  assert.equal(chatCalls()[0].body.models, undefined);
});

test("filtro de imagem remove principal e fallbacks sem modalidade image antes do POST", async () => {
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

test("PDF exige modalidade file, document ou pdf e não vai a modelo só com imagem", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(openRouterResponse()));

  await openRouterGenerate(attachmentPayload("application/pdf"), "image-only", undefined, {
    fallbacks: ["document-ready", "file-ready"],
    catalog: [
      catalogModel("image-only", { inputs: ["text", "image"] }),
      catalogModel("document-ready", { inputs: ["text", "document"] }),
      catalogModel("file-ready", { inputs: ["text", "file"] }),
    ],
  });

  assert.equal(chatCalls()[0].body.model, "document-ready");
  assert.equal(chatCalls()[0].body.models, undefined);
  assert.equal(chatCalls()[0].body.messages.at(-1).content[0].type, "file");
});

test("áudio exige modalidade audio antes de enviar input_audio", async () => {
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

test("sem nenhum modelo compatível não envia anexo a um candidato incompatível", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(openRouterResponse()));

  await assert.rejects(
    () =>
      openRouterGenerate(attachmentPayload("image/png"), "text-only", undefined, {
        fallbacks: ["also-text"],
        catalog: [catalogModel("text-only"), catalogModel("also-text")],
      }),
    /compatível/i,
  );
  assert.equal(chatCalls().length, 0);
});

test("Gemini sem chave OpenRouter mantém URLs, corpo e fallback do chat", async () => {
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

test("Gemini sem chave OpenRouter mantém fallback e schema do Canvas", async () => {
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

test("Chat usa prefs chat e substitui o label pelo modelo efetivo da resposta", async () => {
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

test("Canvas usa o catálogo all, filtra structured_outputs e reutiliza seu cache", async () => {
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

test("modelo Canvas salvo ausente do catálogo falha antes de qualquer POST", async () => {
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
    /acme\/missing.*catálogo|catálogo.*acme\/missing/i,
  );
  assert.equal(chatCalls().length, 0);
});

test("Chat com anexo e MCP filtra principal e fallbacks antes de enviar a referência", async () => {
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
    mcpEnabledApps: { geminiDocs: true },
    onAgentStep: () => {},
  });

  assert.equal(chatCalls().length, 1);
  assert.equal(chatCalls()[0].body.model, "acme/chat");
  assert.equal(chatCalls()[0].body.model, "acme/chat");
  assert.equal(chatCalls()[0].body.models, undefined);
  assert.ok(chatCalls()[0].body.tools.some((tool) => tool.type === "function"));
  assert.ok(
    chatCalls()[0].body.messages.some((message) =>
      Array.isArray(message.content) && message.content.some((part) => part.type === "image_url"),
    ),
  );
});

for (const status of [400, 429, 503]) {
  test(`erro ${status} codificado em HTTP 200 tenta o próximo candidato compatível`, async () => {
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

test("400 que some ao repetir o principal sem reasoning não passa para o fallback", async () => {
  configure({ openRouterKey: "sk-test" });
  let first = true;
  installFetch((call) => {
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

test("429 em todos os candidatos devolve o último erro e não repete o principal duas vezes", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => jsonResponse({ error: { code: 429, message: `limite em ${call.body.model}` } }));

  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["fallback"],
  });
  assert.equal(response.status, 429);
  assert.equal(chatCalls().length, 2);
});

test("quando todos os erros codificados falham, o consumer recebe o último erro real", async () => {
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

test("401 codificado em HTTP 200 não tenta fallback nem vira sucesso", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse({ error: { code: 401, message: "unauthorized" } }));

  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["fallback"],
  });

  assert.equal(response.status, 401);
  assert.equal(chatCalls().length, 1);
  assert.deepEqual(await response.json(), { error: { code: 401, message: "unauthorized" } });
});

test("401 não gera nova tentativa no cliente", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse({ error: { message: "unauthorized" } }, 401));

  const response = await openRouterGenerate(textPayload(), "principal", undefined, {
    fallbacks: ["fallback"],
  });

  assert.equal(response.status, 401);
  assert.equal(chatCalls().length, 1);
});

test("cancelamento não gera nova tentativa no cliente", async () => {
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

test("400 com reasoning repete o mesmo modelo sem reasoning nem require_parameters", async () => {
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

test("429 final leva o último modelo no cabeçalho e a mensagem o nomeia", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => jsonResponse({ error: { code: 429, message: `limite em ${call.body.model}` } }, 429));

  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["fallback"] });

  assert.equal(response.status, 429);
  assert.equal(response.headers.get("x-openrouter-model"), "fallback");
  assert.match(await openRouterFailureMessage(response), /429\)? ?no modelo fallback|modelo fallback/);
});

test("Retry-After curto espera antes do próximo candidato", async () => {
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

test("Gemma (:free) recebe a instrução de sistema no turno do usuário, sem papel system", async () => {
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

test("400 que cita instrução de sistema repete sem papel system e com o texto no usuário", async () => {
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

test("lista [principal, f1, f2]: 429 e 503 passam pela ordem, cada tentativa aparece no trace e não há dupla tentativa", async () => {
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
  assert.match(routes[0], /Tentou principal \(429\), passou para f1/);
  assert.match(routes[1], /Tentou f1 \(503\), passou para f2/);
});

test("com todos falhando, o app tenta cada modelo uma vez e para na lista", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => jsonResponse({ error: { code: 429, message: `limite em ${call.body.model}` } }));
  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["f1", "f2"] });
  assert.equal(response.status, 429);
  assert.deepEqual(chatCalls().map((c) => c.body.model), ["principal", "f1", "f2"]);
  assert.equal(response.headers.get("x-openrouter-model"), "f2");
});

test("queda de rede no principal passa para o próximo modelo e aparece no trace", async () => {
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
  assert.match(routes[0], /Tentou principal \(falha de rede ou resposta inválida\), passou para f1/);
});

test("resposta que não é JSON passa para o próximo modelo", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "principal") return new Response("<html>gateway</html>", { status: 200 });
    return jsonResponse(openRouterResponse("de f1", "f1"));
  });
  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["f1"] });
  assert.equal((await response.json()).candidates[0].content.parts[0].text, "de f1");
  assert.deepEqual(chatCalls().map((c) => c.body.model), ["principal", "f1"]);
});

test("401 continua interrompendo e não tenta o próximo modelo", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse({ error: { message: "unauthorized" } }, 401));
  const response = await openRouterGenerate(textPayload(), "principal", undefined, { fallbacks: ["f1"] });
  assert.equal(response.status, 401);
  assert.equal(chatCalls().length, 1);
});
