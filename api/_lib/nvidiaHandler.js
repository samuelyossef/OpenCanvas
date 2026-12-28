// Proxy for the NVIDIA hosted API (integrate.api.nvidia.com/v1). NVIDIA does not send CORS headers,
// so the browser cannot call it directly. This function forwards two calls only: model listing and
// chat completions. The user's own key arrives in the `x-nvidia-api-key` header, is used for that
// request and is never stored, logged or returned.

export const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const KEY_HEADER = "x-nvidia-api-key";
const MAX_KEY_LENGTH = 4096;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
// Upper bound for one upstream call. Chat with large models can be slow, but a call that never ends
// should answer with an error instead of holding the function open.
export const UPSTREAM_TIMEOUT_MS = 120_000;

// Only these routes are forwarded; anything else is refused.
const ROUTES = {
  "GET models": { upstream: "models", method: "GET" },
  "POST chat/completions": { upstream: "chat/completions", method: "POST" },
};

const json = (status, body) => ({ status, contentType: "application/json", text: JSON.stringify(body) });

// One line per call: route, stage, status and duration. Never the key, the body or the reply text.
const defaultLog = (line) => console.log(`[nvidia-proxy] ${JSON.stringify(line)}`);

/**
 * `fetchImpl` is injected so the tests run without network access.
 * Returns `{ status, contentType, text }`; the caller writes it out unchanged.
 */
export async function handleNvidia(
  { method = "GET", headers = {}, body = "", query = {} } = {},
  { fetchImpl = fetch, timeoutMs = UPSTREAM_TIMEOUT_MS, log = defaultLog } = {},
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
  if (route.method === "POST") {
    if (!payload || payload === "\"\"") return json(400, { error: { message: "Corpo da requisição vazio." } });
    if (Buffer.byteLength(payload, "utf8") > MAX_BODY_BYTES) return json(413, { error: { message: "Pedido grande demais." } });
  }

  // The whole exchange, body included, sits inside the try: a reset while the body is read must
  // answer with an error, never throw out of the function.
  try {
    report("upstream-request", null);
    const upstream = await fetchImpl(`${NVIDIA_BASE_URL}/${route.upstream}`, {
      method: route.method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        ...(route.method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: route.method === "POST" ? payload : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    report("upstream-headers", upstream.status);
    const text = await upstream.text();
    report("upstream-body", upstream.status);
    return {
      status: upstream.status,
      contentType: upstream.headers.get("content-type") || "application/json",
      text,
    };
  } catch (error) {
    // Names only: the message can contain the upstream URL or details that should stay out of logs.
    report(`failed:${error?.name || "Error"}`, null);
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      return json(504, { error: { message: "A NVIDIA demorou demais para responder. Tente de novo ou escolha outro modelo." } });
    }
    return json(502, { error: { message: "Não foi possível falar com a API da NVIDIA agora." } });
  }
}
