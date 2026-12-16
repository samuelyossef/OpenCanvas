// Gemini API quota errors (HTTP 429): user-facing messages and retry rule.
// Pure module (no fetch or localStorage) so it can be tested in Node.

export const AI_STUDIO_RATE_LIMIT_URL = "https://aistudio.google.com/rate-limit";
export const GEMINI_BILLING_URL = "https://ai.google.dev/gemini-api/docs/billing";

/** Image generation quota error. `noRetry` applies when the plan's quota is zero. */
export class GeminiQuotaError extends Error {
  constructor(info) {
    super(info.message);
    this.name = "GeminiQuotaError";
    this.code = "quota";
    this.status = 429;
    this.info = info;
    this.noRetry = info.limitZero;
  }
}

/** Erro 503 (alta demanda, temporário) da imagem. */
export class GeminiBusyError extends Error {
  constructor() {
    super(
      "O modelo de imagem do Gemini está com alta demanda agora. É temporário: o app tentou de novo algumas vezes e não conseguiu. Aguarde um pouco e tente de novo."
    );
    this.name = "GeminiBusyError";
    this.code = "busy";
    this.status = 503;
  }
}

/** Retry delay for 503, in ms, increasing. Only 503 is retried; 429 never goes through here. */
export const BUSY_RETRY_DELAYS_MS = [3000, 8000];

/** Extracts the `error` object from the API's JSON body. Returns null if the body is not JSON with an error. */
export function parseGeminiErrorBody(bodyText) {
  if (!bodyText || typeof bodyText !== "string") return null;
  try {
    const json = JSON.parse(bodyText);
    return json && typeof json.error === "object" && json.error !== null ? json.error : null;
  } catch {
    return null;
  }
}

/** Converts the body of a generic error into short text, without raw JSON. */
export function cleanGeminiErrorMessage(bodyText) {
  const error = parseGeminiErrorBody(bodyText);
  if (error?.message) return String(error.message).split("\n")[0].trim();
  return String(bodyText || "").trim().slice(0, 200);
}

/** Tempo de espera em segundos, a partir de RetryInfo.retryDelay ("62667s") ou da frase da mensagem. */
function retryAfterSecondsOf(error, raw) {
  const retryInfo = (error?.details || []).find((d) => /RetryInfo/.test(d?.["@type"] || ""));
  const delay = /^(\d+(?:\.\d+)?)s$/.exec(String(retryInfo?.retryDelay || ""));
  if (delay) return Math.ceil(Number(delay[1]));
  const phrase = /retry in (?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+(?:\.\d+)?)s)?/i.exec(raw);
  if (phrase && (phrase[1] || phrase[2] || phrase[3])) {
    return Math.ceil(Number(phrase[1] || 0) * 3600 + Number(phrase[2] || 0) * 60 + Number(phrase[3] || 0));
  }
  return 0;
}

/** Espera em português: "17 h", "45 min" ou "30 s". */
export function formatRetryWait(seconds) {
  if (!seconds || seconds <= 0) return "";
  if (seconds >= 3600) return `${Math.round(seconds / 3600)} h`;
  if (seconds >= 60) return `${Math.round(seconds / 60)} min`;
  return `${seconds} s`;
}

/**
 * Parses an error response. Returns null when it is not a quota 429.
 * `limitZero`: the plan has no quota for this model (e.g., the free image tier), so retrying does not help.
 */
export function analyzeGeminiQuotaError(status, bodyText, modelFallback = "") {
  if (status !== 429) return null;
  const error = parseGeminiErrorBody(bodyText);
  const raw = `${error?.message || ""}\n${bodyText || ""}`;
  const modelMatch = /model:\s*([\w.\-]+)/.exec(raw);
  const model = modelMatch ? modelMatch[1] : modelFallback;
  const freeTier = /free[_ ]tier/i.test(raw);
  const limitZero = /limit:\s*0(?![.\d])/.test(raw);
  const retryAfterSeconds = retryAfterSecondsOf(error, raw);
  return { status: 429, model, freeTier, limitZero, retryAfterSeconds, message: imageQuotaMessage({ model, freeTier, limitZero, retryAfterSeconds }) };
}

/** Short message for the user. No JSON, no key, with the next step. */
export function imageQuotaMessage({ model, freeTier, limitZero, retryAfterSeconds }) {
  const modelLabel = model ? ` (${model})` : "";
  if (limitZero) {
    return (
      `Sua chave Gemini não tem cota para gerar imagens${modelLabel}: o plano gratuito não inclui esse modelo. ` +
      `Repetir não resolve. Ative o faturamento no Google AI Studio para liberar a cota (${GEMINI_BILLING_URL}), ` +
      `escolha outro modelo de imagem no seletor da mensagem ou use o OpenRouter, se tiver chave.`
    );
  }
  const wait = formatRetryWait(retryAfterSeconds);
  const when = wait ? `Tente de novo em cerca de ${wait}` : "Tente de novo em alguns minutos";
  const plan = freeTier ? " Seu plano gratuito tem limite baixo para imagens." : "";
  return `Cota do Gemini esgotada para o modelo de imagem${modelLabel}.${plan} ${when}, ou confira seus limites em ${AI_STUDIO_RATE_LIMIT_URL}.`;
}

/** Error ready to throw when the response is a quota 429; otherwise null. */
export function geminiQuotaErrorFrom(status, bodyText, modelFallback = "") {
  const info = analyzeGeminiQuotaError(status, bodyText, modelFallback);
  return info ? new GeminiQuotaError(info) : null;
}

/**
 * Model fallback rule: only retries with the fallback model when the failure is not a zero quota.
 * A 429 with limit 0 does not go to the fallback, because the plan covers neither model.
 */
export function shouldTryFallbackModel({ quota, hasFallback }) {
  return Boolean(hasFallback) && !quota?.limitZero;
}

/** Error ready to throw when the response is a 503; otherwise null. */
export function geminiBusyErrorFrom(status) {
  return status === 503 ? new GeminiBusyError() : null;
}
