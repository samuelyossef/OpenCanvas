import test from "node:test";
import assert from "node:assert/strict";

import { chatComposerOptions, formatContextWindow, formatModelPrice } from "./openrouterCatalog.js";

test("formats prompt and completion prices per million tokens", () => {
  assert.equal(
    formatModelPrice({ prompt: "0.000003", completion: "0.000015" }),
    "Input US$ 3,00 /1M · Output US$ 15,00 /1M"
  );
});

test("compacts equal prices", () => {
  assert.equal(
    formatModelPrice({ prompt: "0.0000025", completion: "0.0000025" }),
    "US$ 2,50 /1M (input and output)"
  );
});

test("marks negative prices as variable", () => {
  assert.equal(formatModelPrice({ prompt: "-1", completion: "-1" }), "Variable price");
});

test("returns null when there is no usable price", () => {
  assert.equal(formatModelPrice({}), null);
  assert.equal(formatModelPrice(null), null);
});

// --- Testes de descoberta, cache reservas do catálogo (Task 1) ---

const calls = [];

const CHAT_MODEL = {
  id: "acme/chat-1",
  name: "Chat One",
  description: "Modelo de chat",
  context_length: 128000,
  architecture: { input_modalities: ["text"], output_modalities: ["text"] },
  supported_parameters: ["tools", "structured_outputs"],
  pricing: { prompt: "0.000001", completion: "0.000002" },
};

const SPEECH_MODEL = {
  id: "acme/voice-1",
  name: "Voice One",
  description: "Modelo de voz",
  input_modalities: [{ type: "text" }],
  output_modalities: [
    {
      type: "speech",
      voice: { values: ["alloy", "nova"] },
      response_format: { values: ["mp3", "wav"] },
    },
  ],
  supported_parameters: [{ type: "structured_outputs" }, "tools"],
};

const IMAGE_MODEL = {
  id: "acme/image-1",
  name: "Image One",
  description: "Gera e edita imagens",
  input_modalities: ["text", "image"],
  output_modalities: [{ type: "image" }],
  supported_parameters: [{ name: "input_references" }, { id: "seed" }],
};

const CATALOGS = {
  "output_modalities=text": [CHAT_MODEL],
  "output_modalities=all": [CHAT_MODEL, SPEECH_MODEL, IMAGE_MODEL],
  "/images/models": [IMAGE_MODEL],
  "/audio/speech/models": [SPEECH_MODEL],
  "output_modalities=decisions": [],
};

function payloadFor(url) {
  for (const [needle, data] of Object.entries(CATALOGS)) {
    if (url.includes(needle)) return data;
  }
  return [];
}

globalThis.window = { localStorage: {
  getItem: () => null,
  setItem: () => { throw new Error("catálogo não pode ser gravado no localStorage"); },
  removeItem: () => {},
} };
const fetchMock = async (url, options = {}) => {
  calls.push({ url: String(url), options });
  return {
    ok: true,
    status: 200,
    json: async () => ({ data: payloadFor(String(url)) }),
  };
};
globalThis.fetch = fetchMock;

const {
  fetchCatalog,
  fetchAllCatalogs,
  normalizeModel,
  searchModels,
  isChatCompatible,
  supportsStructured,
  supportsImageEdit,
  supportsVoice,
  supportsResponseFormat,
} = await import("./openrouterCatalog.js");

test.beforeEach(() => {
  calls.length = 0;
});

test("'all' catalog requests output_modalities=all and keeps the dedicated endpoints", async () => {
  await fetchCatalog("all", { force: true });
  await fetchCatalog("image", { force: true });
  await fetchCatalog("speech", { force: true });
  await fetchCatalog("chat", { force: true });

  const urls = calls.map((c) => c.url);
  assert.ok(urls.some((u) => u === "https://openrouter.ai/api/v1/models?output_modalities=all"));
  assert.ok(urls.some((u) => u === "https://openrouter.ai/api/v1/images/models"));
  assert.ok(urls.some((u) => u === "https://openrouter.ai/api/v1/audio/speech/models"));
  assert.ok(urls.some((u) => u === "https://openrouter.ai/api/v1/models?output_modalities=text"));
});

test("in-memory cache reuses the result; force reloads", async () => {
  const first = await fetchCatalog("all", { force: true });
  const second = await fetchCatalog("all");
  assert.equal(first, second);
  const fetchesAfterFirst = calls.length;
  await fetchCatalog("all");
  assert.equal(calls.length, fetchesAfterFirst);
  await fetchCatalog("all", { force: true });
  assert.equal(calls.length, fetchesAfterFirst + 1);
});

test("cache exposes loading metadata (loadedAt) without localStorage", async () => {
  const list = await fetchCatalog("speech", { force: true });
  assert.equal(typeof list.loadedAt, "string");
  assert.ok(!Number.isNaN(Date.parse(list.loadedAt)));
});

test("unknown kind throws an error", async () => {
  await assert.rejects(() => fetchCatalog("inexistente"), /Unknown catalog/i);
});

test("non-ok response throws an error with the status", async () => {
  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(() => fetchCatalog("all", { force: true }), /503/);
  globalThis.fetch = fetchMock;
});

test("Authorization: Bearer only when the key is provided; the key is never in the URL", async () => {
  await fetchCatalog("all", { force: true, apiKey: "sk-secreta-123" });
  const withKey = calls.at(-1);
  assert.equal(withKey.options.headers?.Authorization, "Bearer sk-secreta-123");
  assert.ok(!withKey.url.includes("sk-secreta-123"));

  calls.length = 0;
  await fetchCatalog("image", { force: true });
  const withoutKey = calls.at(-1);
  assert.equal(withoutKey.options.headers?.Authorization, undefined);

  calls.length = 0;
  await fetchCatalog("speech", { force: true, apiKey: "   " });
  assert.equal(calls.at(-1).options.headers?.Authorization, undefined);
});

test("fetchAllCatalogs fetches all, image and speech in parallel", async () => {
  calls.length = 0;
  const result = await fetchAllCatalogs({ force: true });
  assert.ok(Array.isArray(result.all) && Array.isArray(result.image) && Array.isArray(result.speech));
  assert.equal(calls.length, 3);
  const urls = calls.map((c) => c.url);
  assert.ok(urls.some((u) => u.includes("output_modalities=all")));
  assert.ok(urls.some((u) => u.includes("/images/models")));
  assert.ok(urls.some((u) => u.includes("/audio/speech/models")));
});

test("normalizeModel accepts modalities as a string and as an object", () => {
  const fromStrings = normalizeModel({
    id: "x/strings",
    input_modalities: ["text"],
    output_modalities: ["text", "image"],
  });
  assert.deepEqual(fromStrings.inputModalities, ["text"]);
  assert.deepEqual(fromStrings.outputModalities, ["text", "image"]);

  const fromObjects = normalizeModel({
    id: "x/objetos",
    input_modalities: [{ type: "text" }, { modality: "ignored-sem-type" }],
    output_modalities: [{ type: "speech", voice: { values: ["onyx"] } }],
  });
  assert.deepEqual(fromObjects.inputModalities, ["text"]);
  assert.deepEqual(fromObjects.outputModalities, ["speech"]);
});

test("normalizeModel normalizes typed supported_parameters (objects) to strings", () => {
  const model = normalizeModel({
    id: "x/typed",
    supported_parameters: [{ type: "structured_outputs" }, { name: "tools" }, { id: "seed" }, "plain", { desconhecido: 1 }, 42],
  });
  assert.deepEqual(model.supportedParameters, ["structured_outputs", "tools", "seed", "plain"]);
});

test("normalizeModel extracts voice and response format from the speech descriptor", () => {
  const model = normalizeModel(SPEECH_MODEL);
  assert.deepEqual(model.speech.voiceValues, ["alloy", "nova"]);
  assert.deepEqual(model.speech.responseFormatValues, ["mp3", "wav"]);
  assert.deepEqual(model.outputModalities, ["speech"]);
});

test("normalizeModel without voice descriptors returns speech null", () => {
  const model = normalizeModel(CHAT_MODEL);
  assert.equal(model.speech, null);
});

test("normalizeModel tolerates malformed input without throwing", () => {
  const model = normalizeModel(null);
  assert.equal(model.id, "");
  assert.deepEqual(model.outputModalities, []);
  assert.deepEqual(model.supportedParameters, []);
});

test("isChatCompatible requires text output", () => {
  const list = [normalizeModel(CHAT_MODEL), normalizeModel(SPEECH_MODEL)];
  assert.equal(isChatCompatible(list[0]), true);
  assert.equal(isChatCompatible(list[1]), false);
});

test("supportsStructured recognizes written or typed parameters", () => {
  assert.equal(supportsStructured(normalizeModel(CHAT_MODEL)), true);
  assert.equal(supportsStructured(normalizeModel(SPEECH_MODEL)), true);
  assert.equal(supportsStructured(normalizeModel(IMAGE_MODEL)), false);
});

test("supportsImageEdit accepts declared input references (string or object) or image input", () => {
  const byTypedParam = normalizeModel({
    id: "x/edit-1",
    input_modalities: ["text"],
    output_modalities: ["image"],
    supported_parameters: [{ name: "input_references" }],
  });
  assert.equal(supportsImageEdit(byTypedParam), true);

  const byInputImage = normalizeModel({
    id: "x/edit-2",
    input_modalities: ["text", "image"],
    output_modalities: ["image"],
    supported_parameters: [],
  });
  assert.equal(supportsImageEdit(byInputImage), true);

  const textOnly = normalizeModel({
    id: "x/gen-only",
    input_modalities: ["text"],
    output_modalities: ["image"],
    supported_parameters: ["seed"],
  });
  assert.equal(supportsImageEdit(textOnly), false);
});

test("supportsVoice filters by declared voice; with no specific voice, accepts any speech model", () => {
  const voice = normalizeModel(SPEECH_MODEL);
  assert.equal(supportsVoice(voice, "alloy"), true);
  assert.equal(supportsVoice(voice, "fenrir"), false);
  assert.equal(supportsVoice(voice), true);
  assert.equal(supportsVoice(normalizeModel(CHAT_MODEL), "alloy"), false);
});

test("supportsResponseFormat filters by declared format; with no format, accepts any speech model", () => {
  const voice = normalizeModel(SPEECH_MODEL);
  assert.equal(supportsResponseFormat(voice, "mp3"), true);
  assert.equal(supportsResponseFormat(voice, "flac"), false);
  assert.equal(supportsResponseFormat(voice), true);
  assert.equal(supportsResponseFormat(normalizeModel(CHAT_MODEL), "mp3"), false);
});

test("searchModels filters by name, id and description", () => {
  const list = [normalizeModel(CHAT_MODEL), normalizeModel(IMAGE_MODEL)];
  assert.deepEqual(searchModels(list, "chat").map((m) => m.id), ["acme/chat-1"]);
  assert.deepEqual(searchModels(list, "imagens").map((m) => m.id), ["acme/image-1"]);
  assert.equal(searchModels(list, "").length, 2);
});

test("formats the context window in tokens", () => {
  assert.equal(formatContextWindow(128000), "128K tokens");
  assert.equal(formatContextWindow(1048576), "1M tokens");
  assert.equal(formatContextWindow(8192), "8K tokens");
  assert.equal(formatContextWindow(null), "");
  assert.equal(formatContextWindow(0), "");
});

test("Chat selector lists only text models, with the context window as a note", () => {
  const options = chatComposerOptions([
    { id: "a/text", name: "Texto", outputModalities: ["text"], contextLength: 128000 },
    { id: "b/image", name: "Imagem", outputModalities: ["image"], contextLength: null },
    { id: "c/none", name: "", outputModalities: ["text"] },
  ]);
  assert.deepEqual(options, [
    { id: "a/text", name: "Texto", note: "128K tokens" },
    { id: "c/none", name: "c/none", note: "" },
  ]);
  assert.deepEqual(chatComposerOptions(undefined), []);
});