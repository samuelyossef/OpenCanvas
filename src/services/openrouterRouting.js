import { t } from "../i18n/index.js";
// Pure assembly of OpenRouter routing fields. No imports or window access: testable in Node.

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

/** Normalizes a list of slugs: accepts a comma-separated string or an array, removes empties and duplicates. */
export function normalizeSlugs(value) {
  const list = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(list.map((s) => String(s).trim()).filter(Boolean))];
}

/** Unique model list for the `models` field: primary first, then fallbacks (max 3). */
export function buildModelFields(prefs) {
  const model = prefs.model;
  const fallbacks = [...new Set((prefs.fallbacks || []).filter((id) => id && id !== model))].slice(0, MAX_FALLBACKS);
  return fallbacks.length ? { model, models: [model, ...fallbacks] } : { model };
}

/** `provider` object for requests. `chat` = Chat Completions (Chat and Canvas). */
export function buildProvider(routing, { chat = false, models = [] } = {}) {
  const provider = {};
  if (routing.order?.length) {
    provider.order = normalizeSlugs(routing.order);
  } else if (routing.sort) {
    // The "none" partition only makes sense with several models in the `models` array.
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

// HTTP statuses that allow trying the next candidate (rate limits, conflicts, and server errors).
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
        const abort = new Error(t("svc.requestCancelled"));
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
 * Runs `request(modelId)` in candidate order, skipping incompatible ones.
 * - AbortError e HTTP 401 interrompem imediatamente (nunca tentam o próximo).
 * - 400/402/403/404/408/409/413/422/429 e 5xx tentam o próximo candidato.
 * - Any other error (or an error without `status`) ends the chain with that error.
 * - Devolve `{ result, model, attempts }`, onde `result` é exatamente o valor devolvido por
 *   `request` and `attempts` list the candidates actually called (incompatible ones are left out).
 * - If no candidate works, throws the last error. With no usable candidate, throws its own error.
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
      const abort = new Error(t("svc.requestCancelled"));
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
      // The caller asked to stop here (e.g. repeated rate limits): the list is not walked to the end.
      if (err?.stopFallback) {
        onAttempt?.({ modelId, status, message: err?.message || "", nextCandidate: null });
        throw err;
      }
      // No HTTP response (network drop, invalid JSON) also moves on to the next model.
      if (!Number.isFinite(status) || isRetryableStatus(status)) {
        lastError = err;
        // Each eligible failure is reported, with the next candidate, so the chat shows the order.
        onAttempt?.({ modelId, status, message: err?.message || "", nextCandidate: candidates[i + 1] ?? null });
        // Rate limit with a short Retry-After: waits before the next candidate.
        if (err?.retryAfterMs > 0) await delay(err.retryAfterMs, signal);
        continue;
      }
      throw err;
    }
  }
  if (lastError) throw lastError;
  const err = new Error(t("svc.noCompatibleModelOp"));
  err.code = "NO_COMPATIBLE_MODEL";
  throw err;
}

/**
 * Keeps only the candidates the catalog confirms with the predicate. Without a catalog (network failure),
 * the list stays as is and OpenRouter itself responds if something is not accepted.
 */
export function keepCatalogCandidates(catalog, ids, predicate) {
  if (!catalog || !catalog.length) return ids;
  return ids.filter((id) => {
    const model = catalog.find((m) => m.id === id);
    return Boolean(model) && predicate(model);
  });
}
