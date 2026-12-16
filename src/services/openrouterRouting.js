// Montagem pura dos campos de roteamento do OpenRouter. Sem imports nem acesso a window: testável no node.

export const MAX_FALLBACKS = 3;

export const DEFAULT_ROUTING = {
  sort: null, // null | "price" | "throughput" | "latency"
  partition: "model", // "model" | "none" (apenas Chat/Canvas com vários modelos)
  order: [],
  only: [],
  ignore: [],
  allowFallbacks: true,
  requireParameters: false,
  dataCollection: "allow", // "allow" | "deny"
  zdr: false,
  maxPrice: { prompt: "", completion: "", image: "", request: "" },
};

/** Normaliza uma lista de slugs: aceita string separada por vírgula ou array, remove vazios e duplicados. */
export function normalizeSlugs(value) {
  const list = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(list.map((s) => String(s).trim()).filter(Boolean))];
}

/** Lista de modelos únicos para o campo `models`: principal primeiro, depois fallbacks (máx. 3). */
export function buildModelFields(prefs) {
  const model = prefs.model;
  const fallbacks = [...new Set((prefs.fallbacks || []).filter((id) => id && id !== model))].slice(0, MAX_FALLBACKS);
  return fallbacks.length ? { model, models: [model, ...fallbacks] } : { model };
}

/** Objeto `provider` das requisições. `chat` = Chat Completions (Chat e Canvas). */
export function buildProvider(routing, { chat = false, models = [] } = {}) {
  const provider = {};
  if (routing.order?.length) {
    provider.order = normalizeSlugs(routing.order);
  } else if (routing.sort) {
    // Partição "none" só faz sentido com vários modelos no array `models`.
    provider.sort =
      routing.partition === "none" && chat && models.length > 1
        ? { by: routing.sort, partition: "none" }
        : routing.sort;
  }
  const only = normalizeSlugs(routing.only || []);
  const ignore = normalizeSlugs(routing.ignore || []);
  if (only.length) provider.only = only;
  if (ignore.length) provider.ignore = ignore;
  provider.allow_fallbacks = routing.allowFallbacks !== false;
  if (chat && routing.requireParameters) provider.require_parameters = true;
  if (routing.dataCollection === "deny") provider.data_collection = "deny";
  if (routing.zdr) provider.zdr = true;
  if (chat) {
    const maxPrice = {};
    for (const key of ["prompt", "completion", "image", "request"]) {
      const value = Number(routing.maxPrice?.[key]);
      if (routing.maxPrice?.[key] !== "" && routing.maxPrice?.[key] != null && Number.isFinite(value) && value >= 0) {
        maxPrice[key] = value;
      }
    }
    if (Object.keys(maxPrice).length) provider.max_price = maxPrice;
  }
  return provider;
}

// Status HTTP que autorizam tentar o próximo candidato (limites, conflitos e erros de servidor).
const RETRYABLE_STATUS = new Set([400, 402, 403, 404, 408, 409, 413, 422, 429]);

export function isRetryableStatus(status) {
  if (!Number.isFinite(status)) return false;
  return RETRYABLE_STATUS.has(status) || (status >= 500 && status < 600);
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        const abort = new Error("A requisição foi cancelada.");
        abort.name = "AbortError";
        reject(abort);
      },
      { once: true },
    );
  });
}

function isAbortError(err) {
  return err?.name === "AbortError" || err?.code === 20 || err?.code === "ABORT_ERR";
}

/**
 * Executa `request(modelId)` na ordem dos candidatos, pulando os incompatíveis.
 * - AbortError e HTTP 401 interrompem imediatamente (nunca tentam o próximo).
 * - 400/402/403/404/408/409/413/422/429 e 5xx tentam o próximo candidato.
 * - Qualquer outro erro (ou erro sem `status`) encerra a cadeia com esse erro.
 * - Devolve `{ result, model, attempts }`, onde `result` é exatamente o valor devolvido por
 *   `request` e `attempts` lista os candidatos efetivamente chamados (incompatíveis ficam de fora).
 * - Se nenhum candidato funcionar, lança o último erro. Sem candidato utilizável, lança erro próprio.
 */
export async function runWithModelFallback({ modelIds, request, isCompatible, signal, onAttempt } = {}) {
  if (typeof request !== "function") {
    throw new TypeError("runWithModelFallback: `request` é obrigatório.");
  }
  const candidates = [...new Set((Array.isArray(modelIds) ? modelIds : []).filter((id) => typeof id === "string" && id))];
  const attempts = [];
  let lastError = null;
  for (let i = 0; i < candidates.length; i++) {
    const modelId = candidates[i];
    if (isCompatible && !isCompatible(modelId)) continue;
    if (signal?.aborted) {
      const abort = new Error("A requisição foi cancelada.");
      abort.name = "AbortError";
      throw abort;
    }
    attempts.push(modelId);
    try {
      const result = await request(modelId);
      return { result, model: modelId, attempts };
    } catch (err) {
      if (isAbortError(err)) throw err;
      const status = err?.status;
      if (status === 401) throw err;
      // Sem resposta HTTP (queda de rede, JSON inválido) também passa ao próximo modelo.
      if (!Number.isFinite(status) || isRetryableStatus(status)) {
        lastError = err;
        // Cada falha elegível é reportada, com o próximo candidato, para o chat mostrar a ordem.
        onAttempt?.({ modelId, status, message: err?.message || "", nextCandidate: candidates[i + 1] ?? null });
        // Limite de taxa com Retry-After curto: espera antes do próximo candidato.
        if (err?.retryAfterMs > 0) await delay(err.retryAfterMs, signal);
        continue;
      }
      throw err;
    }
  }
  if (lastError) throw lastError;
  const err = new Error("Nenhum modelo compatível disponível para esta operação.");
  err.code = "NO_COMPATIBLE_MODEL";
  throw err;
}

/**
 * Mantém só os candidatos que o catálogo confirma com o predicado. Sem catálogo (falha de rede),
 * a lista segue como está e o próprio OpenRouter responde se algo não for aceito.
 */
export function keepCatalogCandidates(catalog, ids, predicate) {
  if (!catalog || !catalog.length) return ids;
  return ids.filter((id) => {
    const model = catalog.find((m) => m.id === id);
    return Boolean(model) && predicate(model);
  });
}
