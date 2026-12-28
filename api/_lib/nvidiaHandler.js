// Proxy for the NVIDIA hosted API (integrate.api.nvidia.com/v1). NVIDIA does not send CORS headers,
// so the browser cannot call it directly. This function forwards two calls only: model listing and
// chat completions. The user's own key arrives in the `x-nvidia-api-key` header, is used for that
// request and is never stored, logged or returned.

export const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const KEY_HEADER = "x-nvidia-api-key";
const MAX_KEY_LENGTH = 4096;
const MAX_BODY_BYTES = 8 * 1024 * 1024;

// Only these routes are forwarded; anything else is refused.
const ROUTES = {
  "GET models": { upstream: "models", method: "GET" },
  "POST chat/completions": { upstream: "chat/completions", method: "POST" },
};

const json = (status, body) => ({ status, contentType: "application/json", text: JSON.stringify(body) });

/**
 * `fetchImpl` is injected so the tests run without network access.
 * Returns `{ status, contentType, text }`; the caller writes it out unchanged.
 */
export async function handleNvidia({ method = "GET", headers = {}, body = "", query = {} } = {}, { fetchImpl = fetch } = {}) {
  const path = String(query.path || "");
  const route = ROUTES[`${String(method).toUpperCase()} ${path}`];
  if (!route) return json(404, { error: { message: "Rota não encontrada." } });

  const keyEntry = Object.entries(headers).find(([name]) => name.toLowerCase() === KEY_HEADER);
  const key = String(keyEntry?.[1] || "").trim();
  if (!key) return json(401, { error: { message: "Falta a chave da NVIDIA." } });
  if (key.length > MAX_KEY_LENGTH) return json(400, { error: { message: "Chave da NVIDIA inválida." } });

  const payload = typeof body === "string" ? body : JSON.stringify(body ?? "");
  if (route.method === "POST") {
    if (!payload || payload === "\"\"") return json(400, { error: { message: "Corpo da requisição vazio." } });
    if (Buffer.byteLength(payload, "utf8") > MAX_BODY_BYTES) return json(413, { error: { message: "Pedido grande demais." } });
  }

  let upstream;
  try {
    upstream = await fetchImpl(`${NVIDIA_BASE_URL}/${route.upstream}`, {
      method: route.method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        ...(route.method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: route.method === "POST" ? payload : undefined,
    });
  } catch {
    return json(502, { error: { message: "Não foi possível falar com a API da NVIDIA agora." } });
  }

  return {
    status: upstream.status,
    contentType: upstream.headers.get("content-type") || "application/json",
    text: await upstream.text(),
  };
}
