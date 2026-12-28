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

/** Chat Completions no formato da NVIDIA (compatível com OpenAI): mensagens e ferramentas de função. */
export function toNvidiaBody(payload, model) {
  const { tools = [], generationConfig: config = {} } = payload;
  const body = { model, messages: toMessages(payload) };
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

/**
 * Chamada de texto ao modelo NVIDIA escolhido. Devolve um Response no formato Gemini; em erro, lança
 * um Error com `status` e a mensagem da NVIDIA. Sem reserva automática: o usuário escolhe um modelo.
 */
export async function nvidiaGenerate(payload, model, signal) {
  const prepared = await pdfPartsToText(payload);
  const res = await fetchWithAttemptTimeout(
    fetch,
    `${NVIDIA_PROXY_PATH}?path=chat/completions`,
    { method: "POST", headers: nvidiaHeaders(getNvidiaApiKey()), body: JSON.stringify(toNvidiaBody(prepared, model)) },
    { signal }
  );
  if (!res.ok) throw await nvidiaError(res);
  const json = await res.json();
  if (json.error) {
    const error = new Error(`NVIDIA: ${json.error.message || "falha ao gerar resposta"}`);
    error.status = 502;
    throw error;
  }
  return Response.json(fromOpenRouter(json));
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
