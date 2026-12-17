// OpenRouter como provedor de texto. Recebe o payload no formato Gemini e devolve a resposta
// in this same format, so chat, Canvas and the MCP loop keep working unchanged.
import { getOpenRouterApiKey } from "../config/apiKey.js";
import { logEvent } from "../lib/activityLog.js";
import { buildModelFields, buildProvider, runWithModelFallback } from "./openrouterRouting.js";
import { fetchWithAttemptTimeout } from "./requestAttempt.js";
import { modelSupportsState, stateRequirements } from "./openrouterDecisions.js";
import { DEFAULT_ROUTING } from "../config/openrouterPrefs.js";
import { fetchCatalog, supportsImageEdit, supportsVoice } from "./openrouterCatalog.js";

// Limites da busca na web (openrouter:web_search): até 3 buscas e 5 resultados por pedido.
export const WEB_SEARCH_TOOL = {
  type: "openrouter:web_search",
  parameters: { engine: "exa", max_uses: 3, max_results: 5 },
};

const URL_CHAT = "https://openrouter.ai/api/v1/chat/completions";
const URL_DECISIONS = "https://openrouter.ai/api/v1/decisions";
const URL_SPEECH = "https://openrouter.ai/api/v1/audio/speech";

// Automatic format preference per candidate (when the user has not persisted a format).
const SPEECH_FORMAT_PREFERENCE = ["mp3", "pcm", "wav"];

/** Gemini uses uppercase types ("OBJECT"); JSON Schema uses lowercase. */
function toJsonSchema(schema) {
  if (!schema || typeof schema !== "object") return schema;
  const out = { ...schema };
  if (typeof out.type === "string") out.type = out.type.toLowerCase();
  if (out.items) out.items = toJsonSchema(out.items);
  if (out.properties) {
    out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, toJsonSchema(v)]));
    out.additionalProperties = false;
  }
  return out;
}

function toContentPart(part) {
  if (typeof part.text === "string") return { type: "text", text: part.text };
  const { mimeType = "", data = "" } = part.inlineData || {};
  const url = `data:${mimeType};base64,${data}`;
  if (mimeType.startsWith("image/")) return { type: "image_url", image_url: { url } };
  if (mimeType === "application/pdf") return { type: "file", file: { filename: "anexo.pdf", file_data: url } };
  if (mimeType.startsWith("audio/")) {
    const format = mimeType.split("/")[1].replace("mpeg", "mp3").replace("x-", "");
    return { type: "input_audio", input_audio: { data, format } };
  }
  return { type: "text", text: `[Anexo ${mimeType} não suportado por este provedor]` };
}

function toMessages({ systemInstruction, contents = [] }) {
  const messages = [];
  const system = (systemInstruction?.parts || []).map((p) => p.text).join("\n\n");
  if (system) messages.push({ role: "system", content: system });

  let pendingIds = [];
  for (const { role, parts = [] } of contents) {
    const raw = parts.find((p) => p.openrouterMessage)?.openrouterMessage;
    if (raw) {
      messages.push({ role: "assistant", ...raw });
      pendingIds = (raw.tool_calls || []).map((c) => c.id);
    } else if (parts.some((p) => p.functionResponse)) {
      // Responses follow the same order as the calls.
      parts.forEach((p, i) =>
        messages.push({
          role: "tool",
          tool_call_id: pendingIds[i],
          content: JSON.stringify(p.functionResponse.response),
        })
      );
    } else if (role === "model") {
      messages.push({ role: "assistant", content: parts.map((p) => p.text || "").join("") });
    } else {
      messages.push({ role: "user", content: parts.map(toContentPart) });
    }
  }
  return messages;
}

/**
 * Chat Completions body. `opts.fallbacks` and `opts.routing` come from the function's preferences.
 * Without fallbacks, the request uses only `model`; with fallbacks, it sends `models` with unique IDs.
 */
export function toOpenRouterBody(payload, model, opts = {}) {
  const { generationConfig: config = {}, tools = [] } = payload;
  const fields = buildModelFields({ model, fallbacks: opts.fallbacks || [] });
  const body = { ...fields, messages: toMessages(payload) };
  const routing = { ...DEFAULT_ROUTING, ...(opts.routing || {}) };
  const provider = buildProvider(routing, { chat: true, models: fields.models || [] });
  if (Object.keys(provider).length) body.provider = provider;


  const functions = tools.flatMap((t) => t.functionDeclarations || []);
  if (functions.length) {
    body.tools = functions.map((f) => ({
      type: "function",
      function: { name: f.name, description: f.description, parameters: toJsonSchema(f.parameters) },
    }));
  }
  // Web search through the current OpenRouter path, billed separately from the model.
  if (tools.some((t) => t.google_search)) {
    body.tools = [...(body.tools || []), WEB_SEARCH_TOOL];
  }

  const effort = config.thinkingConfig?.thinkingLevel?.toLowerCase();
  if (effort) body.reasoning = { effort };
  if (config.responseSchema) {
    body.response_format = {
      type: "json_schema",
      json_schema: { name: "resposta", strict: true, schema: toJsonSchema(config.responseSchema) },
    };
  }
  return body;
}

export function fromOpenRouter(json) {
  const message = json?.choices?.[0]?.message || {};
  const content = typeof message.content === "string" ? message.content : "";
  const parts = [];
  if (message.reasoning) parts.push({ thought: true, text: message.reasoning });
  if (content) parts.push({ text: content });
  for (const call of message.tool_calls || []) {
    let args = {};
    try {
      args = JSON.parse(call.function.arguments || "{}");
    } catch {
      // malformed arguments: the tool responds with its own error
    }
    parts.push({ functionCall: { name: call.function.name, args } });
  }
  if (message.tool_calls?.length) parts[0].openrouterMessage = message;

  const chunks = [];
  const supports = [];
  const encoder = new TextEncoder();
  for (const { url_citation: cite } of (message.annotations || []).filter((a) => a.type === "url_citation")) {
    let index = chunks.findIndex((c) => c.web.uri === cite.url);
    if (index === -1) index = chunks.push({ web: { uri: cite.url, title: cite.title } }) - 1;
    if (cite.end_index > 0) {
      // Offsets em caracteres; as citações são inseridas por bytes.
      const endIndex = encoder.encode(content.slice(0, cite.end_index)).length;
      supports.push({ segment: { endIndex }, groundingChunkIndices: [index] });
    }
  }

  return {
    model: json?.model,
    candidates: [{ content: { parts }, groundingMetadata: { groundingChunks: chunks, groundingSupports: supports } }],
  };
}

/** Mesmo contrato de um fetch do generateContent: devolve um Response no formato Gemini. */
function requirementsFor(payload, overrides = {}) {
  const parts = (payload.contents || []).flatMap((content) => content.parts || []);
  const mimeTypes = parts.map((part) => String(part.inlineData?.mimeType || "").toLowerCase());
  const inputModalities = new Set(overrides.inputModalities || []);
  const parameters = new Set(overrides.supportedParameters || overrides.parameters || []);
  return {
    image: Boolean(overrides.image || inputModalities.has("image") || mimeTypes.some((mime) => mime.startsWith("image/"))),
    document: Boolean(
      overrides.document ||
        overrides.pdf ||
        ["document", "file", "pdf"].some((name) => inputModalities.has(name)) ||
        mimeTypes.includes("application/pdf")
    ),
    audio: Boolean(overrides.audio || inputModalities.has("audio") || mimeTypes.some((mime) => mime.startsWith("audio/"))),
    tools: Boolean(
      overrides.tools || parameters.has("tools") || (payload.tools || []).some((tool) => tool.functionDeclarations?.length)
    ),
    structured: Boolean(
      overrides.structured ||
        overrides.structuredOutputs ||
        overrides.structured_outputs ||
        parameters.has("structured_outputs") ||
        payload.generationConfig?.responseSchema
    ),
  };
}

function modelSupports(model, requirements) {
  if (!model) return false;
  const inputs = new Set((model.inputModalities || []).map((name) => String(name).toLowerCase()));
  const outputs = new Set((model.outputModalities || []).map((name) => String(name).toLowerCase()));
  const parameters = new Set((model.supportedParameters || []).map((name) => String(name).toLowerCase()));
  if (!outputs.has("text")) return false;
  if (requirements.image && !inputs.has("image")) return false;
  if (requirements.document && !["document", "file", "pdf"].some((name) => inputs.has(name))) return false;
  if (requirements.audio && !inputs.has("audio")) return false;
  if (requirements.tools && !parameters.has("tools")) return false;
  if (requirements.structured && !parameters.has("structured_outputs")) return false;
  return true;
}

async function resolveCompatibleModels(payload, model, opts, signal) {
  const fields = buildModelFields({ model, fallbacks: opts.fallbacks || [] });
  const candidates = fields.models || [model];
  const requirements = requirementsFor(payload, opts.requirements);
  const hasSpecialRequirements = Object.values(requirements).some(Boolean);
  if (!hasSpecialRequirements && !Array.isArray(opts.catalog)) return candidates;

  let catalog = opts.catalog;
  if (!Array.isArray(catalog)) {
    try {
      catalog = await fetchCatalog("all", { apiKey: getOpenRouterApiKey(), signal });
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      opts.onAgentStep?.({
        type: "route",
        label: "Aviso: compatibilidade não confirmada porque o catálogo não está disponível; fallbacks não verificados foram ignorados.",
      });
      return [model];
    }
  }

  const byId = new Map(catalog.map((item) => [item.id, item]));
  if (requirements.structured && !byId.has(model)) {
    throw new Error(`O modelo de Canvas "${model}" não está presente no catálogo do OpenRouter. Escolha um modelo disponível.`);
  }
  const compatible = candidates.filter((id) => modelSupports(byId.get(id), requirements));
  if (!compatible.length) {
    const error = new Error("Nenhum modelo compatível disponível para os anexos e ferramentas desta operação.");
    error.code = "NO_COMPATIBLE_MODEL";
    throw error;
  }
  return compatible;
}

/** Chat line for each eligible failure: which model failed, why, and where the app went next. */
function routeLabel({ modelId, status, nextCandidate }) {
  const why = Number.isFinite(status) ? String(status) : "falha de rede ou resposta inválida";
  const next = nextCandidate ? `passou para ${nextCandidate}` : "não há mais modelos na lista";
  return `Tentou ${modelId} (${why}), ${next}`;
}

/** OpenRouter Retry-After, in seconds, capped at 3 s: a short pause before the next candidate. */
const MAX_RETRY_AFTER_MS = 3000;
const DEFAULT_429_PAUSE_MS = 1000;
function retryAfterMsFrom(res) {
  const seconds = Number(res?.headers?.get?.("retry-after"));
  if (!Number.isFinite(seconds) || seconds <= 0) return res?.status === 429 ? DEFAULT_429_PAUSE_MS : 0;
  return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
}

/** Alguns modelos (ex.: Gemma no OpenRouter) recusam o papel `system`: junta a instrução no primeiro turno do usuário. */
export function mergeSystemIntoUser(body) {
  const systemTexts = body.messages.filter((m) => m.role === "system").map((m) => String(m.content || ""));
  if (!systemTexts.length) return body;
  const rest = body.messages.filter((m) => m.role !== "system");
  const system = systemTexts.join("\n\n");
  const firstUser = rest.findIndex((m) => m.role === "user");
  if (firstUser === -1) return { ...body, messages: [{ role: "user", content: system }, ...rest] };
  const user = rest[firstUser];
  const merged = Array.isArray(user.content)
    ? [{ type: "text", text: system }, ...user.content]
    : `${system}\n\n${user.content ?? ""}`;
  const messages = rest.map((m, i) => (i === firstUser ? { ...m, content: merged } : m));
  return { ...body, messages };
}

/** Models that reject system instructions, identified by ID. */
export function rejectsSystemRole(modelId) {
  return /gemma/i.test(String(modelId || ""));
}

/** Body without the fields a 400 often rejects: reasoning and require_parameters/max_price. */
function leanChatBody(body) {
  const { reasoning: _reasoning, ...rest } = body;
  if (rest.provider) {
    const { require_parameters: _rp, max_price: _mp, ...provider } = rest.provider;
    return { ...rest, provider };
  }
  return rest;
}

/** Mesmo contrato de um fetch do generateContent: devolve um Response no formato Gemini. */
/** Logs the same attempt the chat shows (onAttempt event of the fallback runner). */
function logFallbackAttempt(category, { modelId, status, nextCandidate }) {
  const motivo = status ? `(${status})` : "(sem resposta)";
  logEvent({
    level: "warn",
    category,
    message: nextCandidate
      ? `Tentou ${modelId} ${motivo}; passando para ${nextCandidate}`
      : `Tentou ${modelId} ${motivo}; não há outro modelo na fila`,
    details: { modelo: modelId, status: status ?? null, proximo: nextCandidate ?? null },
  });
}

export async function openRouterGenerate(payload, model, signal, opts = {}) {
  const modelIds = await resolveCompatibleModels(payload, model, opts, signal);
  // One request per model, in list order: without `models`, so there is no double attempt
  // (the provider does not repeat the fallbacks the app already tries).
  // After a 400, the following requests go out without the fields the provider rejected.
  let lean = false;
  // After a 400 that cites instructions/system, the instruction goes in the user turn.
  let mergeSystem = false;
  const sendChat = async (modelId, fallbacks, useLean) => {
    const fullBody = toOpenRouterBody(payload, modelId, { ...opts, fallbacks });
    const leaned = useLean ? leanChatBody(fullBody) : fullBody;
    const body = mergeSystem || rejectsSystemRole(modelId) ? mergeSystemIntoUser(leaned) : leaned;
    // Tempo limite por tentativa: sem resposta, o runner abaixo passa ao próximo modelo.
    const res = await fetchWithAttemptTimeout(
      fetch,
      URL_CHAT,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getOpenRouterApiKey()}` },
        body: JSON.stringify(body),
      },
      { signal }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      let detail = "";
      try {
        detail = JSON.parse(text)?.error?.message || "";
      } catch {
        /* body is not JSON */
      }
      const error = new Error(detail ? `OpenRouter (${res.status}): ${detail}` : `OpenRouter respondeu ${res.status}.`);
      error.status = res.status;
      error.modelId = modelId;
      error.retryAfterMs = retryAfterMsFrom(res);
      error.response = new Response(text, { status: res.status, headers: { "Content-Type": "application/json" } });
      throw error;
    }
    const json = await res.json();
    // OpenRouter also returns errors with HTTP 200.
    const responseError = json.error || json.choices?.[0]?.error;
    if (responseError) {
      const code = Number(responseError?.code);
      const status = Number.isInteger(code) && code >= 400 && code < 600 ? code : 502;
      const error = new Error(`OpenRouter (${status}): ${responseError?.message || "Erro na geração"}`);
      error.status = status;
      error.modelId = modelId;
      error.retryAfterMs = 0;
      error.response = Response.json({ error: responseError }, { status });
      throw error;
    }
    return Response.json(fromOpenRouter(json));
  };
  try {
    const { result } = await runWithModelFallback({
      modelIds,
      signal,
      onAttempt: (event) => {
        logFallbackAttempt("chat", event);
        opts.onRoute?.(routeLabel(event));
      },
      request: async (modelId) => {
        try {
          return await sendChat(modelId, [], lean);
        } catch (error) {
          if (error?.status !== 400) throw error;
          // 400 pode vir da forma do corpo (models, reasoning, require_parameters). Repete o mesmo
          // model once without those fields; if it still fails, the runner moves to the next one.
          lean = true;
          if (/instruc|system|developer|sistema/i.test(error.message || "")) mergeSystem = true;
          return sendChat(modelId, [], true);
        }
      },
    });
    return result;
  } catch (error) {
    if (error.response) {
      // The model that failed last goes in the header, so the message can say which one it was.
      const text = await error.response.text().catch(() => "");
      const headers = { "Content-Type": "application/json" };
      if (error.modelId) headers["x-openrouter-model"] = error.modelId;
      return new Response(text, { status: error.response.status, headers });
    }
    throw error;
  }
}

/** OpenRouter error with the real message (authentication, credits, privacy, incompatibility). */
async function openRouterError(res) {
  let message = `OpenRouter respondeu ${res.status}.`;
  try {
    const json = await res.json();
    if (json?.error?.message) message = `OpenRouter (${res.status}): ${json.error.message}`;
  } catch {
    /* body is not JSON */
  }
  const error = new Error(message);
  error.status = res.status;
  return error;
}

function providerFor(routing) {
  // Imagem e voz: só roteamento entre provedores. max_price e require_parameters ficam de fora.
  const { allow_fallbacks, order, only, ignore, data_collection, zdr, sort } = buildProvider(
    { ...DEFAULT_ROUTING, ...(routing || {}) },
    { chat: false }
  );
  const provider = { allow_fallbacks, order, only, ignore, data_collection, zdr, sort };
  for (const key of Object.keys(provider)) if (provider[key] === undefined) delete provider[key];
  return provider;
}

/**
 * Image via POST /api/v1/images. Without references it is generation; with references it is editing, and the model
 * must declare input_references support. It never silently falls back to a text-only model.
 */
const IMAGE_URL = "https://openrouter.ai/api/v1/images";
const IMAGE_CATALOG_ERROR =
  "Não foi possível verificar o catálogo de imagens do OpenRouter, então as referências não foram enviadas. Tente de novo ou escolha outro modelo.";

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

/** Downloads the image returned by URL, without the OpenRouter key, and converts it to a data URL. */
async function downloadImage(url, { fetchImpl, signal, fallbackMediaType }) {
  let res;
  try {
    res = await fetchImpl(url, signal ? { signal } : {});
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new Error("Não foi possível baixar a imagem gerada.");
  }
  if (!res.ok) throw new Error(`Não foi possível baixar a imagem gerada (${res.status}).`);
  let bytes;
  try {
    bytes = new Uint8Array(await res.arrayBuffer());
  } catch {
    throw new Error("Não foi possível ler os bytes da imagem gerada.");
  }
  if (!bytes.length) throw new Error("A imagem baixada está vazia.");
  const headerType = String(res.headers?.get?.("content-type") || "").split(";")[0].trim();
  const mediaType = headerType.startsWith("image/") ? headerType : fallbackMediaType;
  return { dataUrl: `data:${mediaType};base64,${bytesToBase64(bytes)}`, mediaType };
}

/**
 * Image via POST /api/v1/images (generation or editing). With references, only models that the
 * catalog confirms accept image input; without a catalog, editing fails before anything is sent.
 * Fallbacks go through the model runner. Returns { dataUrl, mediaType, model } with the model used.
 */
export async function openRouterImage({
  model,
  prompt,
  inputReferences = [],
  fallbacks = [],
  catalog,
  routing,
  signal,
  fetchImpl = fetch,
}) {
  if (!model) throw new Error("Escolha um modelo de imagem nas Configurações.");
  if (inputReferences.length > 16) throw new Error("Imagens de referência: máximo de 16 por pedido.");

  let byId = null;
  if (inputReferences.length) {
    let list = catalog;
    if (!Array.isArray(list)) {
      try {
        list = await fetchCatalog("image", { signal });
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        throw new Error(IMAGE_CATALOG_ERROR);
      }
    }
    byId = new Map(list.map((m) => [m.id, m]));
    const primary = byId.get(model);
    if (!primary) {
      throw new Error(`O modelo "${model}" não está no catálogo de imagens do OpenRouter. Escolha outro em Configurações > OpenRouter > Imagem.`);
    }
    if (!supportsImageEdit(primary)) {
      throw new Error(`O modelo "${model}" não aceita imagens de referência. Escolha um modelo de edição em Configurações > OpenRouter > Imagem.`);
    }
  }

  const provider = providerFor(routing);
  const { result, model: usedModel } = await runWithModelFallback({
    onAttempt: (event) => logFallbackAttempt("imagem", event),
    modelIds: [model, ...fallbacks].filter(Boolean),
    isCompatible: byId
      ? (id) => {
          const entry = byId.get(id);
          return Boolean(entry) && supportsImageEdit(entry);
        }
      : undefined,
    signal,
    request: async (modelId) => {
      const body = { model: modelId, prompt, response_format: "b64_json" };
      if (inputReferences.length) {
        body.input_references = inputReferences.map((url) => ({ type: "image_url", image_url: { url } }));
      }
      if (Object.keys(provider).length) body.provider = provider;
      const res = await fetchImpl(IMAGE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getOpenRouterApiKey()}` },
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) throw await openRouterError(res);
      const json = await res.json();
      const item = json?.data?.[0];
      const fallbackMediaType = item?.media_type || "image/png";
      if (item?.b64_json) return { dataUrl: `data:${fallbackMediaType};base64,${item.b64_json}`, mediaType: fallbackMediaType };
      if (item?.url) return downloadImage(item.url, { fetchImpl, signal, fallbackMediaType });
      throw new Error("OpenRouter não devolveu imagem para este pedido.");
    },
  });
  return { ...result, model: usedModel };
}

/** Wraps 16-bit mono PCM in WAV so the browser can play it. */
export function pcmToWav(pcm, sampleRate = 24000) {
  const header = new DataView(new ArrayBuffer(44));
  const write = (offset, text) => [...text].forEach((c, i) => header.setUint8(offset + i, c.charCodeAt(0)));
  write(0, "RIFF");
  header.setUint32(4, 36 + pcm.byteLength, true);
  write(8, "WAVE");
  write(12, "fmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  write(36, "data");
  header.setUint32(40, pcm.byteLength, true);
  return new Blob([header.buffer, pcm], { type: "audio/wav" });
}

/** Format per candidate: a persisted format is never swapped; the automatic one prefers mp3 → pcm → wav. */
function chooseSpeechFormat(model, wanted) {
  if (wanted) return wanted;
  const declared = model?.speech?.responseFormatValues || [];
  if (!declared.length) return "mp3";
  for (const format of SPEECH_FORMAT_PREFERENCE) {
    if (declared.includes(format)) return format;
  }
  return declared[0];
}

/** Raw PCM (or a rate published in the Content-Type) becomes mono 16-bit WAV; the rest becomes a direct Blob. */
function speechBlobFromBytes(bytes, contentType, { format, sampleRateHint }) {
  const type = String(contentType || "").trim();
  if (format === "pcm" || type.startsWith("audio/pcm") || type.includes("L16")) {
    const rateMatch = type.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : Number(sampleRateHint) || 24000;
    return { blob: pcmToWav(bytes, sampleRate), sampleRate, sampleRateAssumed: !rateMatch && !sampleRateHint };
  }
  return { blob: new Blob([bytes], { type: type || "audio/mpeg" }), sampleRate: null, sampleRateAssumed: false };
}

/**
 * Voice via POST /api/v1/audio/speech with catalog, fallbacks, and per-candidate formats. A persisted
 * voice and format are never silently swapped; incompatible fallbacks leave before the POST; without
 * an available catalog, only the primary tries (with a warning) — never unverified fallbacks.
 * `validateCatalog: false` is internal use of the compatible `openRouterSpeech` wrapper.
 */
export async function openRouterGenerateSpeech({
  model,
  fallbacks = [],
  input,
  voice,
  responseFormat = "",
  instructions,
  sampleRate: sampleRateHint,
  catalog,
  routing,
  signal,
  fetchImpl = fetch,
  validateCatalog = true,
}) {
  if (!model) throw new Error("Escolha um modelo de voz nas Configurações.");
  const post = typeof fetchImpl === "function" ? fetchImpl : fetch;
  const provider = providerFor(routing);

  const fields = buildModelFields({ model, fallbacks });
  let candidates = fields.models || [fields.model];
  let resolvedCatalog = Array.isArray(catalog) ? catalog : null;
  let catalogWarning;

  if (validateCatalog) {
    if (!resolvedCatalog) {
      try {
        resolvedCatalog = await fetchCatalog("speech", { apiKey: getOpenRouterApiKey(), signal });
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        catalogWarning =
          "Aviso: compatibilidade de voz/formato não confirmada porque o catálogo de voz não está disponível; fallbacks não verificados foram ignorados.";
        candidates = [model];
        resolvedCatalog = null;
      }
    }
    if (resolvedCatalog) {
      const byId = new Map(resolvedCatalog.map((item) => [item.id, item]));
      if (!byId.has(model)) {
        throw new Error(`O modelo de voz "${model}" não está presente no catálogo do OpenRouter. Escolha um modelo disponível.`);
      }
      const primary = byId.get(model);
      if (!voice && primary.speech?.voiceValues?.length) {
        throw new Error(`O modelo de voz "${model}" exige uma voz escolhida. Selecione uma voz em Configurações > OpenRouter > Voz.`);
      }
      // A manual voice unknown to the primary is allowed; the warning is recomputed against the
      // effective model after the attempts (a fallback may confirm the voice).
      // A persisted format is never swapped: only candidates that cover it take part (the primary
      // included). With no candidate covering it, an explicit error comes before the POST.
      candidates = candidates.filter((id) => {
        const candidate = byId.get(id);
        if (!candidate) return false;
        const isPrimary = id === model;
        if (!isPrimary && voice && !supportsVoice(candidate, voice)) return false;
        const declaredFormats = candidate.speech?.responseFormatValues || [];
        if (responseFormat && declaredFormats.length && !declaredFormats.includes(responseFormat)) return false;
        return true;
      });
      if (!candidates.length) {
        const error = new Error("Nenhum modelo de voz escolhido aceita esta voz ou formato. Ajuste em Configurações > OpenRouter > Voz.");
        error.code = "NO_COMPATIBLE_MODEL";
        throw error;
      }
    }
  }

  const { result } = await runWithModelFallback({
    modelIds: candidates,
    signal,
    request: async (modelId) => {
      const candidate = resolvedCatalog?.find((item) => item.id === modelId) || null;
      const format = chooseSpeechFormat(candidate, responseFormat);
      const body = { model: modelId, input, response_format: format };
      if (voice) body.voice = voice;
      if (instructions) body.instructions = instructions;
      if (Object.keys(provider).length) body.provider = provider;
      const res = await post(URL_SPEECH, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getOpenRouterApiKey()}` },
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) throw await openRouterError(res);
      const bytes = await res.arrayBuffer();
      if (!bytes || !bytes.byteLength) throw new Error("OpenRouter não devolveu áudio para este pedido.");
      const audio = speechBlobFromBytes(bytes, res.headers?.get?.("content-type"), { format, sampleRateHint });
      return {
        blob: audio.blob,
        model: modelId,
        voice: voice || null,
        responseFormat: format,
        sampleRate: audio.sampleRate,
        sampleRateAssumed: audio.sampleRateAssumed,
      };
    },
  });

  // The voice warning applies to the effective model: a fallback may confirm the voice the primary
  // did not announce; the unavailable-catalog warning stands on its own (in that path there are no fallbacks).
  const effective = resolvedCatalog?.find((item) => item.id === result.model) || null;
  const voiceWarning =
    voice && effective && !supportsVoice(effective, voice)
      ? `Aviso: a voz "${voice}" não é confirmada pelo catálogo para "${result.model}"; o suporte não é afirmado.`
      : null;
  const warning = catalogWarning || voiceWarning;
  return warning ? { ...result, warning } : result;
}

/**
 * Compatible wrapper: same signature and behavior as before (Blob, no catalog). The full logic
 * with fallbacks/catalog lives in `openRouterGenerateSpeech`.
 */
export async function openRouterSpeech({ model, input, voice, responseFormat = "mp3", instructions, sampleRate, routing, signal, fetchImpl = fetch }) {
  const { blob } = await openRouterGenerateSpeech({
    model,
    input,
    voice,
    responseFormat,
    instructions,
    sampleRate,
    routing,
    signal,
    fetchImpl,
    validateCatalog: false,
  });
  return blob;
}

/**
 * Decisions via POST /api/v1/decisions. State with media requires modalities in the catalog:
 * candidates without coverage leave before any POST. Without an available catalog, only the
 * primary tries — never unverified fallbacks. 401 and cancellation stop the chain; total failure
 * throws the last error (the local-rules policy lives in `openRouterDecide`).
 */
export async function openRouterDecisions({ model, fallbacks = [], state, questions, catalog, routing, signal, fetchImpl = fetch }) {
  if (!model) throw new Error("Escolha um modelo de decisions nas Configurações.");
  const post = typeof fetchImpl === "function" ? fetchImpl : fetch;
  const provider = providerFor(routing);

  const requirements = stateRequirements(state);
  const hasSpecialRequirements = Object.values(requirements).some(Boolean);
  const fields = buildModelFields({ model, fallbacks });
  let candidates = fields.models || [fields.model];

  let resolvedCatalog = Array.isArray(catalog) ? catalog : null;
  if (!resolvedCatalog && hasSpecialRequirements) {
    try {
      resolvedCatalog = await fetchCatalog("decisions", { apiKey: getOpenRouterApiKey(), signal });
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      candidates = [model];
      resolvedCatalog = null;
    }
  }
  if (resolvedCatalog) {
    const byId = new Map(resolvedCatalog.map((item) => [item.id, item]));
    if (!byId.has(model)) {
      throw new Error(`O modelo de decisions "${model}" não está presente no catálogo do OpenRouter. Escolha um modelo disponível.`);
    }
    if (hasSpecialRequirements) {
      candidates = candidates.filter((id) => modelSupportsState(byId.get(id), requirements));
      if (!candidates.length) {
        const error = new Error("Nenhum modelo de decisions compatível com o estado desta operação.");
        error.code = "NO_COMPATIBLE_MODEL";
        throw error;
      }
    }
  }

  const { result } = await runWithModelFallback({
    modelIds: candidates,
    signal,
    onAttempt: (event) => logFallbackAttempt("decisions", event),
    request: async (modelId) => {
      const body = { model: modelId, state, questions };
      if (Object.keys(provider).length) body.provider = provider;
      const res = await post(URL_DECISIONS, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getOpenRouterApiKey()}` },
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) throw await openRouterError(res);
      const json = await res.json();
      if (!json?.answers) throw new Error("OpenRouter não devolveu decisões para este pedido.");
      return { model: json.model || modelId, answers: json.answers };
    },
  });
  return result;
}

/**
 * Local-rules policy: returns `{ answers, model }` or `null` when the failure is recoverable
 * (catalog, retryable status, missing compatible candidate). 401 and cancellation propagate for
 * key/flow review — they never become null.
 */
export async function openRouterDecide(args) {
  try {
    return await openRouterDecisions(args);
  } catch (error) {
    if (error?.name === "AbortError" || error?.status === 401) throw error;
    return null;
  }
}
