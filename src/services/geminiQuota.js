// Erros de cota (HTTP 429) da API Gemini: tradução para português e regra de nova tentativa.
// Módulo puro (sem fetch nem localStorage) para ser testável no Node.

export const AI_STUDIO_RATE_LIMIT_URL = "https://aistudio.google.com/rate-limit";
export const GEMINI_BILLING_URL = "https://ai.google.dev/gemini-api/docs/billing";

/** Erro de cota de geração de imagem. `noRetry` vale quando a cota do plano é zero. */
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

/** Espera de repetição para 503, em ms, crescente. Só 503 repete; 429 nunca passa por aqui. */
export const BUSY_RETRY_DELAYS_MS = [3000, 8000];

/** Extrai o objeto `error` do corpo JSON da API. Devolve null se o corpo não for JSON com erro. */
export function parseGeminiErrorBody(bodyText) {
  if (!bodyText || typeof bodyText !== "string") return null;
  try {
    const json = JSON.parse(bodyText);
    return json && typeof json.error === "object" && json.error !== null ? json.error : null;
  } catch {
    return null;
  }
}

/** Converte o corpo de um erro comum em texto curto, sem JSON bruto. */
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
 * Analisa uma resposta de erro. Devolve null quando não é 429 de cota.
 * `limitZero`: o plano não tem cota para este modelo (ex.: free tier de imagem), então repetir não adianta.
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

/** Mensagem curta para o usuário. Sem JSON, sem chave, com o próximo passo. */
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

/** Erro pronto para lançar, quando a resposta é 429 de cota; senão null. */
export function geminiQuotaErrorFrom(status, bodyText, modelFallback = "") {
  const info = analyzeGeminiQuotaError(status, bodyText, modelFallback);
  return info ? new GeminiQuotaError(info) : null;
}

/**
 * Regra de fallback de modelo: só repete com o modelo reserva quando a falha não é cota de zero.
 * Um 429 com limit 0 não passa para o reserva, porque o plano não cobre nenhum dos dois.
 */
export function shouldTryFallbackModel({ quota, hasFallback }) {
  return Boolean(hasFallback) && !quota?.limitZero;
}

/** Erro pronto para lançar quando a resposta é 503; senão null. */
export function geminiBusyErrorFrom(status) {
  return status === 503 ? new GeminiBusyError() : null;
}
