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

const { openRouterImage } = await import("./openrouter.js");
const { callNanoBananaImageAPI } = await import("./gemini.js");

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

function configure({ openRouterKey = "", image, routing } = {}) {
  storage.clear();
  storage.set("espaco-branco:gemini-api-key", "gemini-test");
  if (openRouterKey) { storage.set(OR_KEY, openRouterKey); storage.set("espaco-branco:active-provider", "openrouter"); }
  storage.set(
    PREFS_KEY,
    JSON.stringify({
      functions: {
        image: image || { model: "", fallbacks: [] },
      },
      routing,
    }),
  );
}

const imageCalls = () => calls.filter((call) => call.url.endsWith("/images"));
const catalogCalls = () => calls.filter((call) => call.url.includes("/images/models"));

// Already-normalized model, for direct injection into the service.
const injectedImageModel = (id, { edit = false } = {}) => ({
  id,
  name: id,
  description: id,
  contextLength: 128000,
  inputModalities: edit ? ["text", "image"] : ["text"],
  outputModalities: ["image"],
  supportedParameters: edit ? ["input_references"] : [],
  pricing: {},
  speech: null,
});

// Raw model, as returned by GET /images/models.
const rawImageModel = (id, { edit = false } = {}) => ({
  id,
  name: id,
  description: id,
  context_length: 128000,
  architecture: {
    input_modalities: edit ? ["text", "image"] : ["text"],
    output_modalities: ["image"],
  },
  supported_parameters: edit ? ["input_references"] : [],
  pricing: { prompt: "0", completion: "0" },
});

const b64Image = () => ({ data: [{ b64_json: "aW1hZ2Vt", media_type: "image/png" }] });
const urlImage = (url) => ({ data: [{ url }] });

const pngBytes = (text) =>
  new Response(new TextEncoder().encode(text), {
    status: 200,
    headers: { "Content-Type": "image/png" },
  });

test.beforeEach(() => {
  calls = [];
  configure();
  installFetch(() => {
    throw new Error("fetch inesperado");
  });
});

test("POST /images uses model, prompt and response_format b64_json", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(b64Image()));

  const result = await openRouterImage({ model: "acme/img", prompt: "um gato minimalista" });

  assert.equal(imageCalls().length, 1);
  assert.equal(imageCalls()[0].url, "https://openrouter.ai/api/v1/images");
  assert.equal(imageCalls()[0].options.method, "POST");
  assert.equal(imageCalls()[0].body.model, "acme/img");
  assert.equal(imageCalls()[0].body.prompt, "um gato minimalista");
  assert.equal(imageCalls()[0].body.response_format, "b64_json");
  assert.equal(imageCalls()[0].body.input_references, undefined);
  assert.equal(imageCalls()[0].options.headers.Authorization, "Bearer sk-test");
  assert.deepEqual(result, { dataUrl: "data:image/png;base64,aW1hZ2Vt", mediaType: "image/png", model: "acme/img" });
});

test("serializes references as image_url and keeps the maximum of 16", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(b64Image()));

  await openRouterImage({
    model: "acme/edit",
    prompt: "edite",
    inputReferences: ["data:image/png;base64,AAA", "data:image/jpeg;base64,BBB"],
    catalog: [injectedImageModel("acme/edit", { edit: true })],
  });

  assert.deepEqual(imageCalls()[0].body.input_references, [
    { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,BBB" } },
  ]);

  const dezoito = Array.from({ length: 17 }, (_, i) => `data:image/png;base64,ref${i}`);
  await assert.rejects(
    () => openRouterImage({ model: "acme/edit", prompt: "x", inputReferences: dezoito }),
    /maximum of 16/i,
  );
  assert.equal(imageCalls().length, 1);
});

test("with references, the runner skips the incompatible fallback and no reference leaks to it", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "acme/edit") return jsonResponse({ error: { message: "limite" } }, 429);
    return jsonResponse(b64Image());
  });

  const result = await openRouterImage({
    model: "acme/edit",
    prompt: "edite",
    inputReferences: ["data:image/png;base64,AAA"],
    fallbacks: ["acme/text-only", "acme/desconhecido", "acme/edit-2"],
    catalog: [
      injectedImageModel("acme/edit", { edit: true }),
      injectedImageModel("acme/text-only"),
      injectedImageModel("acme/edit-2", { edit: true }),
    ],
  });

  assert.equal(result.model, "acme/edit-2");
  assert.deepEqual(
    imageCalls().map((call) => call.body.model),
    ["acme/edit", "acme/edit-2"],
  );
  for (const call of imageCalls()) {
    assert.notEqual(call.body.model, "acme/text-only");
    assert.notEqual(call.body.model, "acme/desconhecido");
    // Referências só vão a modelos de edição confirmados no catálogo (principal ou fallback de edição).
    if (call.body.input_references) {
      assert.ok(["acme/edit", "acme/edit-2"].includes(call.body.model));
    }
  }
});

test("primary model missing from the loaded catalog fails before any POST", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(b64Image()));

  await assert.rejects(
    () =>
      openRouterImage({
        model: "acme/ausente",
        prompt: "edite",
        inputReferences: ["data:image/png;base64,AAA"],
        catalog: [injectedImageModel("acme/edit", { edit: true })],
      }),
    /acme\/ausente.*catalog|catalog.*acme\/ausente/i,
  );
  assert.equal(imageCalls().length, 0);
});

test("editing without an available catalog fails explicitly without sending references", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/images/models")) return jsonResponse({}, 503);
    return jsonResponse(b64Image());
  });

  await assert.rejects(
    () => openRouterImage({ model: "acme/edit", prompt: "edite", inputReferences: ["data:image/png;base64,AAA"] }),
    /catalog/i,
  );
  assert.equal(imageCalls().length, 0);
});

test("generation without references keeps the configured candidates and no catalog", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.includes("/images/models")) return jsonResponse({}, 503);
    return jsonResponse(b64Image());
  });

  const result = await openRouterImage({ model: "acme/img", prompt: "gere", fallbacks: ["acme/img-2"] });

  assert.equal(result.model, "acme/img");
  assert.equal(catalogCalls().length, 0);
  assert.equal(imageCalls().length, 1);
  assert.equal(imageCalls()[0].body.model, "acme/img");
});

test("429 on the primary tries the next candidate and returns its ID", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "acme/primary") return jsonResponse({ error: { message: "limite" } }, 429);
    return jsonResponse(b64Image());
  });

  const result = await openRouterImage({ model: "acme/primary", prompt: "x", fallbacks: ["acme/next"] });

  assert.equal(result.model, "acme/next");
  assert.deepEqual(
    imageCalls().map((call) => call.body.model),
    ["acme/primary", "acme/next"],
  );
});

test("retryable status (400) follows the runner policy and tries the next one", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.body.model === "acme/primary") return jsonResponse({ error: { message: "pedido inválido" } }, 400);
    return jsonResponse(b64Image());
  });

  const result = await openRouterImage({ model: "acme/primary", prompt: "x", fallbacks: ["acme/next"] });

  assert.equal(result.model, "acme/next");
  assert.equal(imageCalls().length, 2);
});

test("401 stops immediately, without a retry", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse({ error: { message: "unauthorized" } }, 401));

  await assert.rejects(
    () => openRouterImage({ model: "acme/primary", prompt: "x", fallbacks: ["acme/next"] }),
    (error) => error.status === 401 && /unauthorized/i.test(error.message),
  );
  assert.equal(imageCalls().length, 1);
});

test("cancellation stops immediately, without a retry", async () => {
  configure({ openRouterKey: "sk-test" });
  const abort = new Error("cancelado");
  abort.name = "AbortError";
  installFetch(() => {
    throw abort;
  });

  await assert.rejects(
    () => openRouterImage({ model: "acme/primary", prompt: "x", fallbacks: ["acme/next"] }),
    (error) => error === abort,
  );
  assert.equal(imageCalls().length, 1);
});

test("b64_json without media_type falls back to the image/png default in the current contract", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse({ data: [{ b64_json: "anBlZw==" }] }));

  const result = await openRouterImage({ model: "acme/img", prompt: "x" });

  assert.deepEqual(result, { dataUrl: "data:image/png;base64,anBlZw==", mediaType: "image/png", model: "acme/img" });
});

test("URL response is downloaded by the injected fetchImpl, without forwarding the key", async () => {
  configure({ openRouterKey: "sk-test" });
  const viaFetchImpl = [];
  const fetchImpl = async (url, options = {}) => {
    viaFetchImpl.push(String(url));
    if (String(url).endsWith("/images")) return jsonResponse(urlImage("https://cdn.exemplo/img.png"));
    return pngBytes("bytes-da-imagem");
  };
  installFetch(() => {
    throw new Error("fetch global não deve ser usado quando fetchImpl é injetado");
  });

  const result = await openRouterImage({ model: "acme/img", prompt: "x", fetchImpl });

  assert.deepEqual(viaFetchImpl, ["https://openrouter.ai/api/v1/images", "https://cdn.exemplo/img.png"]);
  assert.equal(result.dataUrl, `data:image/png;base64,${Buffer.from("bytes-da-imagem").toString("base64")}`);
  assert.equal(result.mediaType, "image/png");
  assert.equal(result.model, "acme/img");
});

test("media download does not forward Authorization to the external host", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.endsWith("/images")) return jsonResponse(urlImage("https://cdn.exemplo/img.png"));
    assert.equal(call.options.headers?.Authorization, undefined);
    return pngBytes("bytes");
  });

  const result = await openRouterImage({ model: "acme/img", prompt: "x" });

  assert.ok(result.dataUrl.startsWith("data:image/png;base64,"));
});

test("HTTP failure on download produces an explicit error, not an empty success", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.endsWith("/images")) return jsonResponse(urlImage("https://cdn.exemplo/img.png"));
    return jsonResponse({ error: "gone" }, 404);
  });

  await assert.rejects(
    () => openRouterImage({ model: "acme/img", prompt: "x" }),
    /download/i,
  );
});

test("empty bytes on download produce an explicit error", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.endsWith("/images")) return jsonResponse(urlImage("https://cdn.exemplo/img.png"));
    return new Response(new ArrayBuffer(0), { status: 200, headers: { "Content-Type": "image/png" } });
  });

  await assert.rejects(
    () => openRouterImage({ model: "acme/img", prompt: "x" }),
    /empty|downloaded/i,
  );
});

test("invalid byte reading produces an explicit conversion error", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch((call) => {
    if (call.url.endsWith("/images")) return jsonResponse(urlImage("https://cdn.exemplo/img.png"));
    return {
      ok: true,
      status: 200,
      headers: { get: () => "image/png" },
      arrayBuffer: async () => {
        throw new Error("corrompido");
      },
    };
  });

  await assert.rejects(
    () => openRouterImage({ model: "acme/img", prompt: "x" }),
    /read the bytes|generated image/i,
  );
});

test("without an OpenRouter key or an image model, the Gemini path remains and no POST /images happens", async () => {
  const geminiImage = () =>
    jsonResponse({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { mimeType: "image/png", data: "aW1hZ2Vt" } }, { text: "pronto" }],
          },
        },
      ],
    });

  // 9a — no OpenRouter key
  configure();
  installFetch(() => geminiImage());
  let result = await callNanoBananaImageAPI({ prompt: "um gato" });

  assert.ok(result.imageUrl.startsWith("data:image/png;base64,"));
  assert.equal(result.rawBase64, "aW1hZ2Vt");
  assert.equal(result.mimeType, "image/png");
  assert.ok(calls.every((call) => call.url.includes("generativelanguage.googleapis.com")));
  assert.ok(!calls.some((call) => call.url.includes("openrouter.ai")));

  // 9b — with a key, but no image model configured
  configure({ openRouterKey: "sk-test", image: { model: "", fallbacks: [] } });
  installFetch(() => geminiImage());
  await callNanoBananaImageAPI({ prompt: "um gato" });

  assert.ok(!calls.some((call) => call.url.includes("openrouter.ai")));
});

test("provider keeps order/only/ignore/allow_fallbacks/data_collection/zdr/sort and never require_parameters or max_price", async () => {
  configure({ openRouterKey: "sk-test" });
  installFetch(() => jsonResponse(b64Image()));

  const routing = {
    order: ["openai"],
    only: ["openai"],
    ignore: ["azure"],
    allowFallbacks: false,
    dataCollection: "deny",
    zdr: true,
    sort: "price",
    partition: "none",
    requireParameters: true,
    maxPrice: { prompt: "0.5", completion: "1", image: "2", request: "3" },
  };
  await openRouterImage({ model: "acme/img", prompt: "x", routing });

  assert.deepEqual(imageCalls()[0].body.provider, {
    allow_fallbacks: false,
    order: ["openai"],
    only: ["openai"],
    ignore: ["azure"],
    data_collection: "deny",
    zdr: true,
  });
  assert.equal(imageCalls()[0].body.provider.require_parameters, undefined);
  assert.equal(imageCalls()[0].body.provider.max_price, undefined);

  await openRouterImage({ model: "acme/img", prompt: "x", routing: { sort: "price" } });
  assert.equal(imageCalls()[1].body.provider.sort, "price");
});

test("callNanoBananaImageAPI uses image prefs, filters by the dedicated catalog and falls back", async () => {
  configure({
    openRouterKey: "sk-test",
    image: { model: "acme/edit", fallbacks: ["acme/text-only", "acme/edit-2"] },
  });
  installFetch((call) => {
    if (call.url.includes("/images/models")) {
      return jsonResponse({
        data: [
          rawImageModel("acme/edit", { edit: true }),
          rawImageModel("acme/text-only"),
          rawImageModel("acme/edit-2", { edit: true }),
        ],
      });
    }
    if (call.body.model === "acme/edit") return jsonResponse({ error: { message: "limite" } }, 429);
    return jsonResponse(b64Image());
  });
  const file = {
    name: "base.png",
    size: 8,
    type: "image/png",
    arrayBuffer: async () => new TextEncoder().encode("fixture").buffer,
  };

  const result = await callNanoBananaImageAPI({ prompt: "edite a base", files: [file] });

  assert.deepEqual(catalogCalls().map((call) => call.url), ["https://openrouter.ai/api/v1/images/models"]);
  assert.deepEqual(
    imageCalls().map((call) => call.body.model),
    ["acme/edit", "acme/edit-2"],
  );
  assert.deepEqual(imageCalls()[0].body.input_references, [
    { type: "image_url", image_url: { url: "data:image/png;base64,Zml4dHVyZQ==" } },
  ]);
  assert.equal(result.model, "acme/edit-2");
  assert.equal(result.modelName, "acme/edit-2");
  assert.ok(result.imageUrl.startsWith("data:image/png;base64,"));
  assert.equal(result.mimeType, "image/png");
  assert.ok(result.caption.includes("acme/edit-2"));
});
