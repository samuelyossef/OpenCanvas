// Proxy for the NVIDIA hosted API (integrate.api.nvidia.com/v1). NVIDIA does not send CORS headers,
// so the browser cannot call it directly. This function forwards two calls only: model listing and
// chat completions. The user's own key arrives in the `x-nvidia-api-key` header, is used for that
// request and is never stored, logged or returned.

export const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const KEY_HEADER = "x-nvidia-api-key";
const MAX_KEY_LENGTH = 4096;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
// Limits are on silence, not on total time: a streamed reply can take minutes while it keeps sending.
// Listing models is a short call, so it keeps a total limit.
export const LIST_TIMEOUT_MS = 30_000;
export const STREAM_IDLE_TIMEOUT_MS = 90_000;
// Time allowed for the upstream to send its response headers. Kept below the app's own limit, so the
// app receives this proxy's clear message instead of its own generic timeout.
export const HEADERS_TIMEOUT_MS = 100_000;

// Only these routes are forwarded; anything else is refused.
const ROUTES = {
  "GET models": { upstream: "models", method: "GET" },
  "POST chat/completions": { upstream: "chat/completions", method: "POST" },
};

const json = (status, body) => ({ status, contentType: "application/json", text: JSON.stringify(body) });

// One line per call: route, stage, status and duration. Never the key, the body or the reply text.
const defaultLog = (line) => console.log(`[nvidia-proxy] ${JSON.stringify(line)}`);

/**
 * Wraps an upstream byte stream so that it fails when no bytes arrive for `idleMs`.
 * The upstream is cancelled on failure, so the connection does not stay open.
 */
export function idleGuard(source, idleMs, { onIdle } = {}) {
  const reader = source.getReader();
  return new ReadableStream({
    async pull(controller) {
      let timer;
      const silence = new Promise((_, reject) => {
        timer = setTimeout(() => {
          onIdle?.();
          reject(Object.assign(new Error("idle"), { name: "IdleTimeoutError" }));
        }, idleMs);
      });
      try {
        const { value, done } = await Promise.race([reader.read(), silence]);
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        reader.cancel(error).catch(() => {});
        controller.error(error);
      } finally {
        clearTimeout(timer);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

/**
 * `fetchImpl` and the timeouts are injected so the tests run without network access.
 * Returns `{ status, contentType, text }`, or `{ status, contentType, stream }` for a streamed reply.
 */
export async function handleNvidia(
  { method = "GET", headers = {}, body = "", query = {} } = {},
  {
    fetchImpl = fetch,
    listTimeoutMs = LIST_TIMEOUT_MS,
    idleTimeoutMs = STREAM_IDLE_TIMEOUT_MS,
    headersTimeoutMs = HEADERS_TIMEOUT_MS,
    log = defaultLog,
  } = {},
) {
  const started = Date.now();
  const path = String(query.path || "");
  const report = (stage, status) => log({ route: path, method: String(method).toUpperCase(), stage, status, ms: Date.now() - started });
  const route = ROUTES[`${String(method).toUpperCase()} ${path}`];
  if (!route) {
    report("route", 404);
    return json(404, { error: { message: "Rota não encontrada." } });
  }

  const keyEntry = Object.entries(headers).find(([name]) => name.toLowerCase() === KEY_HEADER);
  const key = String(keyEntry?.[1] || "").trim();
  if (!key) {
    report("key", 401);
    return json(401, { error: { message: "Falta a chave da NVIDIA." } });
  }
  if (key.length > MAX_KEY_LENGTH) return json(400, { error: { message: "Chave da NVIDIA inválida." } });

  const payload = typeof body === "string" ? body : JSON.stringify(body ?? "");
  let streamed = false;
  if (route.method === "POST") {
    if (!payload || payload === "\"\"") return json(400, { error: { message: "Corpo da requisição vazio." } });
    if (Buffer.byteLength(payload, "utf8") > MAX_BODY_BYTES) return json(413, { error: { message: "Pedido grande demais." } });
    try {
      streamed = JSON.parse(payload)?.stream === true;
    } catch {
      return json(400, { error: { message: "O corpo do pedido não é JSON válido." } });
    }
  }

  // The whole exchange, body included, sits inside the try: a reset while the body is read must
  // answer with an error, never throw out of the function.
  // Listing has a total limit. A streamed call gets a limit on its headers only; after that, the idle
  // guard below decides when the reply is stuck.
  const controller = new AbortController();
  const limit = setTimeout(() => controller.abort(), streamed ? headersTimeoutMs : listTimeoutMs);
  try {
    report("upstream-request", null);
    const upstream = await fetchImpl(`${NVIDIA_BASE_URL}/${route.upstream}`, {
      method: route.method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: streamed ? "text/event-stream" : "application/json",
        ...(route.method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: route.method === "POST" ? payload : undefined,
      signal: controller.signal,
    });
    report("upstream-headers", upstream.status);
    const contentType = upstream.headers.get("content-type") || "application/json";

    if (streamed && upstream.ok && upstream.body) {
      // The headers limit ends here: from now on the idle guard watches the body.
      clearTimeout(limit);
      const stream = idleGuard(upstream.body, idleTimeoutMs, {
        onIdle: () => report("failed:idle", upstream.status),
      });
      return { status: upstream.status, contentType: "text/event-stream", stream };
    }

    // A listing keeps its total limit while the body is read, so a stalled body is cut too.
    // The race also cuts a body that ignores the signal; a real body read stops on its own.
    const aborted = new Promise((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(Object.assign(new Error("limit"), { name: "TimeoutError" })), { once: true });
    });
    const text = await Promise.race([upstream.text(), aborted]);
    clearTimeout(limit);
    report("upstream-body", upstream.status);
    return { status: upstream.status, contentType, text };
  } catch (error) {
    clearTimeout(limit);
    // Names only: the message can contain the upstream URL or details that should stay out of logs.
    report(`failed:${error?.name || "Error"}`, null);
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      return json(504, { error: { message: "A NVIDIA demorou demais para responder. Tente de novo ou escolha outro modelo." } });
    }
    return json(502, { error: { message: "Não foi possível falar com a API da NVIDIA agora." } });
  }
}
