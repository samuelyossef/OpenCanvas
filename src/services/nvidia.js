// NVIDIA como provedor de texto (chat e Canvas). Fala com /api/nvidia, que encaminha as chamadas ao
// integrate.api.nvidia.com (o host não aceita chamadas diretas do navegador). Recebe o payload no
// formato Gemini e devolve no mesmo formato, como o OpenRouter faz.
import { getNvidiaApiKey } from "../config/apiKey.js";
import { fetchWithAttemptTimeout } from "./requestAttempt.js";
import { fromOpenRouter, pdfPartsToText, toJsonSchema, toMessages } from "./openrouter.js";

export const NVIDIA_PROXY_PATH = "/api/nvidia";

function nvidiaHeaders(key) {
  return { "Content-Type": "application/json", "x-nvidia-api-key": key };
}

/** Erro com a mensagem da NVIDIA (chave recusada, modelo sem acesso, limite de uso etc.). */
async function nvidiaError(res) {
  let detail = "";
  try {
    const json = await res.json();
    detail = json?.error?.message || (typeof json?.error === "string" ? json.error : "");
  } catch {
    /* corpo que não é JSON */
  }
  const error = new Error(detail ? `NVIDIA (${res.status}): ${detail}` : `NVIDIA respondeu ${res.status}.`);
  error.status = res.status;
  return error;
}

/**
 * Chat Completions no formato da NVIDIA (compatível com OpenAI): mensagens e ferramentas de função.
 * `thinkingMode` ("enabled" | "disabled") só entra no pedido quando é informado; sem ele o modelo decide.
 */
export function toNvidiaBody(payload, model, { thinkingMode } = {}) {
  const { tools = [], generationConfig: config = {} } = payload;
  const body = { model, messages: toMessages(payload) };
  if (thinkingMode) body.chat_template_kwargs = { thinking_mode: thinkingMode };
  const functions = tools.flatMap((tool) => tool.functionDeclarations || []);
  if (functions.length) {
    body.tools = functions.map((f) => ({
      type: "function",
      function: { name: f.name, description: f.description, parameters: toJsonSchema(f.parameters) },
    }));
  }
  if (config.responseSchema) body.response_format = { type: "json_object" };
  return body;
}

// Silence limit for a streamed reply: the clock restarts with every chunk, so a long reasoning phase
// is fine while the model keeps sending. Kept above the proxy's own limit, so the proxy's cut arrives first.
export const CLIENT_IDLE_TIMEOUT_MS = 120_000;

/** Reads the server-sent events of one streamed reply and keeps what the Gemini format needs. */
function createAccumulator() {
  const state = { model: "", content: "", reasoning: "", toolCalls: [], finished: false };
  const addToolDelta = (delta) => {
    const index = Number.isInteger(delta.index) ? delta.index : state.toolCalls.length;
    const call = (state.toolCalls[index] ||= { id: "", type: "function", function: { name: "", arguments: "" } });
    if (delta.id) call.id = delta.id;
    if (delta.function?.name) call.function.name += delta.function.name;
    if (delta.function?.arguments) call.function.arguments += delta.function.arguments;
  };
  const feed = (line) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data) return;
    if (data === "[DONE]") {
      state.finished = true;
      return;
    }
    let chunk;
    try {
      chunk = JSON.parse(data);
    } catch {
      return;
    }
    if (chunk.error) throw new Error(`NVIDIA: ${chunk.error.message || "falha ao gerar resposta"}`);
    if (chunk.model && !state.model) state.model = chunk.model;
    const choice = chunk.choices?.[0];
    const delta = choice?.delta || {};
    if (typeof delta.content === "string") state.content += delta.content;
    const thought = delta.reasoning_content ?? delta.reasoning;
    if (typeof thought === "string") state.reasoning += thought;
    for (const call of delta.tool_calls || []) addToolDelta(call);
    if (choice?.finish_reason) state.finished = true;
  };
  return {
    feed,
    finished: () => state.finished,
    // The same shape a non-streamed reply has, so fromOpenRouter reads both alike.
    toMessage: () => ({
      model: state.model,
      choices: [
        {
          message: {
            role: "assistant",
            content: state.content,
            ...(state.reasoning ? { reasoning: state.reasoning } : {}),
            ...(state.toolCalls.length ? { tool_calls: state.toolCalls.filter(Boolean) } : {}),
          },
        },
      ],
    }),
  };
}

/**
 * Chamada de texto ao modelo NVIDIA escolhido. A resposta vem em fluxo, para o proxy não ficar mudo
 * até o fim. Um limite de silêncio (`idleMs`) corta só quando nada chega por esse tempo.
 * Devolve um Response no formato Gemini; em erro lança um Error com `status` e a mensagem da NVIDIA.
 */
export async function nvidiaGenerate(payload, model, signal, { idleMs = CLIENT_IDLE_TIMEOUT_MS, thinkingMode } = {}) {
  const prepared = await pdfPartsToText(payload);
  const body = { ...toNvidiaBody(prepared, model, { thinkingMode }), stream: true };

  const controller = new AbortController();
  // A signal that is already aborted does not fire its listener again, so it is checked here.
  if (signal?.aborted) controller.abort();
  let idle = false;
  let timer;
  let reader = null;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      idle = true;
      controller.abort();
      // A read left waiting is released here as well, so the loop ends and the idle error is reported.
      reader?.cancel().catch(() => {});
    }, idleMs);
  };
  const onUserAbort = () => controller.abort();
  signal?.addEventListener("abort", onUserAbort, { once: true });
  arm();

  try {
    if (controller.signal.aborted) throw new Error("cancelled before sending");
    const res = await fetch(`${NVIDIA_PROXY_PATH}?path=chat/completions`, {
      method: "POST",
      headers: nvidiaHeaders(getNvidiaApiKey()),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw await nvidiaError(res);
    arm();

    const acc = createAccumulator();
    reader = res.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    for (;;) {
      const { value, done } = await reader.read();
      arm();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop();
      for (const line of lines) acc.feed(line.trim());
    }
    pending += decoder.decode();
    for (const line of pending.split("\n")) acc.feed(line.trim());

    if (!acc.finished()) {
      const error = new Error("A resposta da NVIDIA foi interrompida antes do fim. Tente de novo.");
      error.status = 502;
      throw error;
    }
    return Response.json(fromOpenRouter(acc.toMessage()));
  } catch (error) {
    if (signal?.aborted) {
      const abort = new Error("Pedido cancelado.");
      abort.name = "AbortError";
      throw abort;
    }
    if (idle) {
      const timeout = new Error(`A NVIDIA ficou ${Math.round(idleMs / 1000)} s sem responder. Tente de novo ou escolha outro modelo.`);
      timeout.status = 504;
      throw timeout;
    }
    if (error?.name === "TypeError") {
      const cut = new Error("A conexão com a NVIDIA caiu no meio da resposta. Tente de novo.");
      cut.status = 502;
      throw cut;
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onUserAbort);
  }
}

/** Todos os modelos que a chave pode usar, em ordem alfabética (sem filtrar por tipo). */
export async function fetchNvidiaModels(apiKey, { signal } = {}) {
  const res = await fetchWithAttemptTimeout(
    fetch,
    `${NVIDIA_PROXY_PATH}?path=models`,
    { headers: { "x-nvidia-api-key": apiKey } },
    { signal }
  );
  if (!res.ok) throw await nvidiaError(res);
  const json = await res.json();
  const list = Array.isArray(json?.data) ? json.data : [];
  return list
    .map((m) => ({ id: String(m?.id || ""), owner: String(m?.owned_by || "") }))
    .filter((m) => m.id)
    .sort((a, b) => a.id.localeCompare(b.id));
}
