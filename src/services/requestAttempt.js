import { t } from "../i18n/index.js";
// Uma tentativa a um modelo: tempo limite próprio e regra de passar ao modelo reserva.
// Sem imports nem acesso a window: testável no node.
//
// Regras:
// - Falha de rede (fetch rejeita com TypeError) e tempo esgotado passam ao reserva.
// - Cancelamento do usuário (AbortError) nunca vira tentativa elegível.
// - Status HTTP só passa ao reserva quando está na lista informada pelo chamador (ex.: 403/404/429/503).
// - 401 e demais erros seguem para quem chamou, sem troca de modelo.

export const ATTEMPT_TIMEOUT_MS = 90_000;

export function isAttemptTimeout(err) {
  return err?.code === "ATTEMPT_TIMEOUT";
}

/** Falha sem resposta HTTP: queda de conexão, DNS, ou tempo esgotado. */
export function isNetworkFailure(err) {
  return err?.name === "TypeError" || isAttemptTimeout(err);
}

function userAbortError() {
  const abort = new Error(t("svc.requestCancelled"));
  abort.name = "AbortError";
  return abort;
}

function attemptTimeoutError(timeoutMs) {
  const err = new Error(t("svc.modelTimeout", { seconds: Math.round(timeoutMs / 1000) }));
  err.name = "TimeoutError";
  err.code = "ATTEMPT_TIMEOUT";
  return err;
}

/**
 * fetch that resolves only after the whole body arrived, so an attempt time limit also covers the body.
 * Not for streaming calls.
 */
export async function fetchBuffered(url, init) {
  const res = await fetch(url, init);
  return new Response((await res.text()) || null, { status: res.status, headers: res.headers });
}

/**
 * fetch com tempo limite por tentativa. O tempo conta até chegarem os cabeçalhos da resposta.
 * Cancelar pelo `signal` do usuário continua valendo, inclusive durante a leitura do corpo.
 */
export async function fetchWithAttemptTimeout(fetchImpl, url, init = {}, { signal, timeoutMs = ATTEMPT_TIMEOUT_MS } = {}) {
  if (signal?.aborted) throw userAbortError();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onUserAbort = () => {
    clearTimeout(timer);
    controller.abort();
  };
  signal?.addEventListener("abort", onUserAbort, { once: true });
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) throw attemptTimeoutError(timeoutMs);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envia para `model`; se falhar de forma elegível, envia uma vez para `reserve`.
 * `send(modelId)` deve devolver a Response (ou lançar, em falha de rede).
 * Devolve `{ response, model }`, onde `model` é o modelo que de fato respondeu.
 */
export async function sendWithReserve({ send, model, reserve, reserveStatuses = [], onFallback } = {}) {
  const canFallback = Boolean(reserve) && reserve !== model;
  let res;
  try {
    res = await send(model);
  } catch (err) {
    if (!canFallback || !isNetworkFailure(err)) throw err;
    onFallback?.({ modelo: model, reserva: reserve, motivo: isAttemptTimeout(err) ? t("svc.timeoutReason") : t("svc.networkReason") });
    return { response: await send(reserve), model: reserve };
  }
  if (canFallback && !res.ok && reserveStatuses.includes(res.status)) {
    onFallback?.({ modelo: model, reserva: reserve, status: res.status });
    return { response: await send(reserve), model: reserve };
  }
  return { response: res, model };
}
