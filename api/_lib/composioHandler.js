// Thin Composio proxy. Runs on the server only (Vercel function), so the browser never loads the
// Composio SDK. The user's own Composio project key arrives in a header on every request, is
// used for that request and is never stored, logged or returned.

const KEY_HEADER = "x-composio-api-key";
const USER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const TOOLKIT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const TOOL_SLUG_PATTERN = /^[A-Za-z0-9_]{1,128}$/;
const MAX_KEY_LENGTH = 4096;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_ARGUMENTS_BYTES = 128 * 1024;
const TOOLKITS_PAGE_SIZE = 48; // Composio allows at most 50 per page

export const ACTIONS = ["toolkits", "authorize", "search", "execute"];

const json = (status, body) => ({ status, body });

const AUTH_CONFIG_PATTERN = /^ac_[A-Za-z0-9_-]{1,80}$/;

/** `{ toolkit: "ac_..." }` from the app, or undefined when the shape is not right. */
export function validAuthConfigs(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.length === 0 || entries.length > 10) return undefined;
  for (const [toolkit, id] of entries) {
    if (!TOOLKIT_PATTERN.test(toolkit) || !AUTH_CONFIG_PATTERN.test(String(id))) return undefined;
  }
  return Object.fromEntries(entries.map(([toolkit, id]) => [toolkit, String(id)]));
}

/** Replaces every occurrence of the key and any sk-/ak-/ck- looking token in text. */
export function sanitizeMessage(text, apiKey) {
  let out = String(text ?? "");
  if (apiKey) out = out.split(apiKey).join("[removed]");
  return out.replace(/\b(?:ak|ck|sk)_[A-Za-z0-9_-]{8,}\b/g, "[removed]").slice(0, 300);
}

function headerValue(headers, name) {
  const value = headers?.[name] ?? headers?.[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/** Cross-site pages must not be able to drive the proxy with a stolen key. */
function sameOrigin(headers) {
  const origin = headerValue(headers, "origin");
  if (!origin) return true;
  const host = headerValue(headers, "x-forwarded-host") || headerValue(headers, "host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function shorten(value, apiKey, max = 200) {
  if (value === undefined || value === null || value === "") return undefined;
  return sanitizeMessage(String(value), apiKey).slice(0, max);
}

/** What Composio reported, with the key removed, so a rejected call can be diagnosed. */
function upstreamDetail(error, apiKey) {
  const status = Number(error?.status ?? error?.statusCode ?? error?.cause?.status ?? error?.response?.status);
  const fixes = Array.isArray(error?.possibleFixes)
    ? error.possibleFixes.slice(0, 3).map((fix) => shorten(fix, apiKey)).filter(Boolean)
    : undefined;
  // The SDK sets apiErrorCode to the API's numeric code (4308), and the API's string slug
  // (ToolRouterV2_NoManagedAuth) sits in the error details or in the JSON text of the message.
  const apiSlug =
    error?.details?.slug ??
    error?.cause?.details?.slug ??
    /"slug"\s*:\s*"([A-Za-z0-9_]{1,128})"/.exec(String(error?.message ?? ""))?.[1];
  const detail = {
    upstreamStatus: Number.isFinite(status) && status > 0 ? status : undefined,
    code: shorten(error?.code, apiKey, 80),
    apiErrorCode: shorten(error?.apiErrorCode, apiKey, 80),
    apiSlug: shorten(apiSlug, apiKey, 80),
    requestId: shorten(error?.requestId, apiKey, 80),
    cause: shorten(error?.cause?.message, apiKey),
    possibleFixes: fixes?.length ? fixes : undefined,
  };
  return Object.fromEntries(Object.entries(detail).filter(([, v]) => v !== undefined));
}

function classify(error, apiKey, step) {
  const detail = { step, ...upstreamDetail(error, apiKey) };
  const status = detail.upstreamStatus;
  const message = sanitizeMessage(error?.message, apiKey);
  const body = (code) => ({ error: code, message, ...detail });
  if (status === 401) return json(401, body("invalid_key"));
  if (status === 403) return json(403, body("forbidden"));
  if (status === 429) return json(429, body("rate_limited"));
  if (status >= 400 && status < 500) return json(400, body("composio_error"));
  return json(502, body("composio_unavailable"));
}

/**
 * Handles one request. `createClient(apiKey)` returns a Composio client; tests inject a fake.
 * Returns { status, body } and never throws.
 */
export async function handleComposio({ method, headers, body }, { createClient }) {
  if (method !== "POST") return json(405, { error: "method_not_allowed" });
  if (!sameOrigin(headers)) return json(403, { error: "forbidden_origin" });

  const apiKey = String(headerValue(headers, KEY_HEADER) || "").trim();
  if (!apiKey) return json(401, { error: "missing_key" });
  if (apiKey.length > MAX_KEY_LENGTH) return json(400, { error: "invalid_key" });

  let payload = body;
  if (typeof payload === "string") {
    if (payload.length > MAX_BODY_BYTES) return json(413, { error: "too_large" });
    try {
      payload = JSON.parse(payload);
    } catch {
      return json(400, { error: "invalid_json" });
    }
  }
  if (!payload || typeof payload !== "object") return json(400, { error: "invalid_body" });

  const { action, userId, toolkit, query, toolSlug, arguments: args, callbackUrl } = payload;
  if (!ACTIONS.includes(action)) return json(400, { error: "unknown_action" });
  if (!USER_ID_PATTERN.test(String(userId || ""))) return json(400, { error: "invalid_user_id" });

  // Only the login step uses the user's own auth config (the id "ac_..." from their Composio dashboard).
  let authConfigs;
  if (action === "authorize" && payload.authConfigs !== undefined) {
    authConfigs = validAuthConfigs(payload.authConfigs);
    if (!authConfigs) return json(400, { error: "invalid_auth_config" });
  }

  let step = "create_session";
  try {
    const composio = createClient(apiKey);
    const session = await composio.create(userId, authConfigs ? { authConfigs } : undefined);
    step = action;

    if (action === "toolkits") {
      const search = String(payload.search || "").trim().slice(0, 100);
      const cursor = String(payload.cursor || "").slice(0, 500);
      const list = await session.toolkits({
        limit: TOOLKITS_PAGE_SIZE,
        ...(search ? { search } : {}),
        ...(cursor ? { cursor } : {}),
        ...(payload.connectedOnly === true ? { isConnected: true } : {}),
      });
      const items = (list?.items || []).map((item) => ({
        slug: item.slug,
        name: item.name,
        logo: item.logo,
        isNoAuth: Boolean(item.isNoAuth),
        connected: Boolean(item.connection?.isActive) || Boolean(item.isNoAuth),
        status: item.connection?.connectedAccount?.status,
      }));
      return json(200, { items, cursor: list?.cursor || null });
    }

    if (action === "authorize") {
      if (!TOOLKIT_PATTERN.test(String(toolkit || ""))) return json(400, { error: "invalid_toolkit" });
      const options = {};
      if (callbackUrl) {
        let url;
        try {
          url = new URL(callbackUrl);
        } catch {
          return json(400, { error: "invalid_callback_url" });
        }
        if (url.protocol !== "https:" && url.protocol !== "http:") {
          return json(400, { error: "invalid_callback_url" });
        }
        options.callbackUrl = url.toString();
      }
      const request = await session.authorize(toolkit, options);
      return json(200, { redirectUrl: request?.redirectUrl || null, status: request?.status });
    }

    if (action === "search") {
      const text = String(query || "").trim();
      if (!text || text.length > 500) return json(400, { error: "invalid_query" });
      const toolkits = Array.isArray(payload.toolkits)
        ? payload.toolkits.filter((slug) => TOOLKIT_PATTERN.test(String(slug))).slice(0, 10)
        : undefined;
      const result = await session.search({ query: text, toolkits });
      return json(200, { results: result?.results || [], error: result?.error ?? null });
    }

    // execute
    if (!TOOL_SLUG_PATTERN.test(String(toolSlug || ""))) return json(400, { error: "invalid_tool" });
    if (args !== undefined && (typeof args !== "object" || args === null || Array.isArray(args))) {
      return json(400, { error: "invalid_arguments" });
    }
    if (args && JSON.stringify(args).length > MAX_ARGUMENTS_BYTES) {
      return json(413, { error: "too_large" });
    }
    const result = await session.execute(toolSlug, args || {});
    return json(200, {
      data: result?.data ?? null,
      error: result?.error ? sanitizeMessage(result.error, apiKey) : null,
      successful: typeof result?.successful === "boolean" ? result.successful : null,
      logId: result?.logId ?? null,
      resultType: result?.resultType ?? "completed",
    });
  } catch (error) {
    return classify(error, apiKey, step);
  }
}
