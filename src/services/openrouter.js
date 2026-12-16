// OpenRouter como provedor de texto. Recebe o payload no formato Gemini e devolve a resposta
// nesse mesmo formato, para o chat, o Canvas e o loop MCP continuarem iguais.
import { getOpenRouterApiKey } from "../config/apiKey.js";
import { buildModelFields, buildProvider } from "./openrouterRouting.js";
import { decisionCandidates, isRetryableDecisionStatus } from "./openrouterDecisions.js";
import { DEFAULT_ROUTING } from "../config/openrouterPrefs.js";

// Limites da busca na web (openrouter:web_search): até 3 buscas e 5 resultados por pedido.
export const WEB_SEARCH_TOOL = {
  type: "openrouter:web_search",
  parameters: { engine: "exa", max_uses: 3, max_results: 5 },
};

const URL_CHAT = "https://openrouter.ai/api/v1/chat/completions";
const URL_DECISIONS = "https://openrouter.ai/api/v1/decisions";

/** O Gemini usa tipos em maiúsculas ("OBJECT"); o JSON Schema usa minúsculas. */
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
      // As respostas seguem a mesma ordem das chamadas.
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
 * Corpo de Chat Completions. `opts.fallbacks` e `opts.routing` vêm das preferências da função.
 * Sem fallbacks, a requisição usa só `model`; com fallbacks, envia `models` com IDs únicos.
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
  // Busca na web pelo caminho atual do OpenRouter, com custo separado do modelo.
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
      // argumentos malformados: a ferramenta responde com erro próprio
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
export async function openRouterGenerate(payload, model, signal, opts = {}) {
  const res = await fetch(URL_CHAT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getOpenRouterApiKey()}` },
    body: JSON.stringify(toOpenRouterBody(payload, model, opts)),
    signal,
  });
  if (!res.ok) return res;
  const json = await res.json();
  // O OpenRouter também devolve erros com HTTP 200.
  const error = json.error || json.choices?.[0]?.error;
  if (error) return Response.json({ error }, { status: error.code >= 400 && error.code < 600 ? error.code : 502 });
  return Response.json(fromOpenRouter(json));
}

/** Erro do OpenRouter com a mensagem real (autenticação, crédito, privacidade, incompatibilidade). */
async function openRouterError(res) {
  let message = `OpenRouter respondeu ${res.status}.`;
  try {
    const json = await res.json();
    if (json?.error?.message) message = `OpenRouter (${res.status}): ${json.error.message}`;
  } catch {
    /* corpo não é JSON */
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
 * Imagem em POST /api/v1/images. Sem referências é geração; com referências é edição, e o modelo
 * precisa declarar suporte a input_references. Nunca cai silenciosamente para um modelo só-texto.
 */
export async function openRouterImage({ model, prompt, inputReferences = [], routing, signal }) {
  if (!model) throw new Error("Escolha um modelo de imagem nas Configurações.");
  if (inputReferences.length > 16) throw new Error("Imagens de referência: máximo de 16 por pedido.");
  const body = { model, prompt };
  if (inputReferences.length) {
    body.input_references = inputReferences.map((url) => ({ type: "image_url", image_url: { url } }));
  }
  const provider = providerFor(routing);
  if (Object.keys(provider).length) body.provider = provider;
  const res = await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getOpenRouterApiKey()}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await openRouterError(res);
  const json = await res.json();
  const item = json?.data?.[0];
  if (!item?.b64_json) throw new Error("OpenRouter não devolveu imagem para este pedido.");
  return { dataUrl: `data:${item.media_type || "image/png"};base64,${item.b64_json}`, mediaType: item.media_type || "image/png", model };
}

/** Empacota PCM 16-bit mono em WAV para o navegador tocar. */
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

/**
 * Voz em POST /api/v1/audio/speech. Resposta binária. MP3 vem como audio/mpeg; PCM é encapsulado em WAV.
 */
export async function openRouterSpeech({ model, input, voice, responseFormat = "mp3", instructions, sampleRate, routing, signal }) {
  if (!model) throw new Error("Escolha um modelo de voz nas Configurações.");
  const body = { model, input, response_format: responseFormat };
  if (voice) body.voice = voice;
  if (instructions) body.instructions = instructions;
  const provider = providerFor(routing);
  if (Object.keys(provider).length) body.provider = provider;
  const res = await fetch("https://openrouter.ai/api/v1/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getOpenRouterApiKey()}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await openRouterError(res);
  const bytes = await res.arrayBuffer();
  if (responseFormat === "pcm") return pcmToWav(bytes, sampleRate || 24000);
  return new Blob([bytes], { type: res.headers.get("content-type") || "audio/mpeg" });
}

/**
 * Decisions em POST /api/v1/decisions. A rota aceita um `model`, então os fallbacks são
 * tentados aqui, na ordem. 401 e cancelamento interrompem; falha de todos devolve o último erro.
 */
export async function openRouterDecisions({ model, fallbacks = [], state, questions, routing, signal }) {
  if (!model) throw new Error("Escolha um modelo de decisions nas Configurações.");
  const modelIds = decisionCandidates(model, fallbacks);
  const provider = providerFor(routing);
  let lastError = null;

  for (const modelId of modelIds) {
    if (signal?.aborted) {
      const abort = new Error("A requisição foi cancelada.");
      abort.name = "AbortError";
      throw abort;
    }
    const body = { model: modelId, state, questions };
    if (Object.keys(provider).length) body.provider = provider;
    try {
      const res = await fetch(URL_DECISIONS, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getOpenRouterApiKey()}` },
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) throw await openRouterError(res);
      const json = await res.json();
      if (!json?.answers) throw new Error("OpenRouter não devolveu decisões para este pedido.");
      return { model: json.model || modelId, answers: json.answers };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      const status = err?.status;
      if (status === 401) throw err;
      if (isRetryableDecisionStatus(status)) {
        lastError = err;
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error("Nenhum modelo de decisions disponível para esta operação.");
}
