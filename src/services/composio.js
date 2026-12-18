import { getComposioApiKey, getComposioUserId } from "../config/apiKey.js";
import { t } from "../i18n/index.js";

const ENDPOINT = "/api/composio";

export class ComposioError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = "ComposioError";
    this.code = code;
    this.status = status;
  }
}

function messageFor(code, detail) {
  switch (code) {
    case "missing_key":
      return t("composio.err.missingKey");
    case "invalid_key":
      return t("composio.err.invalidKey");
    case "rate_limited":
      return t("composio.err.rateLimited");
    case "composio_unavailable":
      return t("composio.err.unavailable");
    default:
      return detail || t("composio.err.generic");
  }
}

/** Calls the thin proxy. The key goes only in the header and is never logged or returned. */
async function call(action, params = {}, { fetchImpl = fetch, signal } = {}) {
  const apiKey = getComposioApiKey();
  if (!apiKey) throw new ComposioError("missing_key", messageFor("missing_key"), 401);
  let res;
  try {
    res = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-composio-api-key": apiKey },
      body: JSON.stringify({ action, userId: getComposioUserId(), ...params }),
      signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ComposioError("network", t("composio.err.network"), 0);
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body: handled below */
  }
  if (!res.ok) {
    const code = data?.error || (res.status === 404 ? "no_proxy" : "generic");
    const message = code === "no_proxy" ? t("composio.err.noProxy") : messageFor(code, data?.message);
    throw new ComposioError(code, message, res.status);
  }
  return data;
}

export const listComposioToolkits = (options) => call("toolkits", {}, options).then((d) => d.items || []);

/** Returns the Connect Link the person opens to authorize an app. */
export const authorizeComposioToolkit = (toolkit, options) =>
  call("authorize", { toolkit, callbackUrl: globalThis.location?.href }, options).then((d) => d.redirectUrl);

export const searchComposioTools = (query, toolkits, options) =>
  call("search", { query, toolkits }, options).then((d) => d.results || []);

export const executeComposioTool = (toolSlug, args, options) =>
  call("execute", { toolSlug, arguments: args }, options);
