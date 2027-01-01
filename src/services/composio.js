import { getComposioApiKey, getComposioUserId } from "../config/apiKey.js";
import { t } from "../i18n/index.js";
import { buildComposioCallbackUrl } from "../lib/composioReturn.js";

const ENDPOINT = "/api/composio";

export class ComposioError extends Error {
  constructor(code, message, status, detail) {
    super(message);
    this.name = "ComposioError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

/** Composio refuses the login step for toolkits it cannot sign in to by itself (e.g. Twitter). */
export function isNoManagedAuth(data) {
  return (
    data?.apiSlug === "ToolRouterV2_NoManagedAuth" ||
    data?.apiErrorCode === "ToolRouterV2_NoManagedAuth" ||
    /does not manage auth/i.test(String(data?.message ?? ""))
  );
}

/** One line with what Composio reported (never the key), so a rejection can be diagnosed. */
export function describeComposioDetail(data) {
  if (!data || typeof data !== "object") return "";
  const parts = [];
  if (data.upstreamStatus) parts.push(`HTTP ${data.upstreamStatus}`);
  if (data.step) parts.push(data.step);
  if (data.apiErrorCode) parts.push(data.apiErrorCode);
  else if (data.code) parts.push(data.code);
  if (data.message) parts.push(data.message);
  if (data.cause && data.cause !== data.message) parts.push(data.cause);
  if (data.requestId) parts.push(`request ${data.requestId}`);
  return parts.join(" · ");
}

function messageFor(code, detail) {
  switch (code) {
    case "missing_key":
      return t("composio.err.missingKey");
    case "invalid_key":
      return t("composio.err.invalidKey");
    case "forbidden":
      return t("composio.err.forbidden");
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
    const base =
      code === "no_proxy"
        ? t("composio.err.noProxy")
        : isNoManagedAuth(data)
          ? t("composio.err.noManagedAuth")
          : messageFor(code, data?.message);
    const detail = describeComposioDetail(data);
    const message = detail ? `${base} ${t("composio.err.detail", { detail })}` : base;
    const error = new ComposioError(code, message, res.status, detail || undefined);
    error.noManagedAuth = isNoManagedAuth(data);
    throw error;
  }
  return data;
}

/** One page of the catalog. `cursor` from a result asks for the next page. */
export const listComposioToolkits = ({ search, cursor, connectedOnly } = {}, options) =>
  call("toolkits", { search, cursor, connectedOnly }, options).then((d) => ({
    items: d.items || [],
    cursor: d.cursor || null,
  }));

/** Returns the Connect Link the person opens to authorize an app. */
/** An auth config id as Composio shows it in the dashboard: "ac_" followed by letters, digits, "_" or "-". */
export const isComposioAuthConfigId = (value) => /^ac_[A-Za-z0-9_-]{1,80}$/.test(String(value || ""));

/** Returns the Connect Link. `authConfigId` lets the person use their own app credentials (auth config). */
export const authorizeComposioToolkit = (toolkit, { authConfigId, ...options } = {}) =>
  call(
    "authorize",
    {
      toolkit,
      callbackUrl: globalThis.location?.href ? buildComposioCallbackUrl(globalThis.location.href, toolkit) : undefined,
      ...(authConfigId ? { authConfigs: { [toolkit]: authConfigId } } : {}),
    },
    options,
  ).then((d) => d.redirectUrl);

export const searchComposioTools = (query, toolkits, options) =>
  call("search", { query, toolkits }, options).then((d) => d.results || []);

export const executeComposioTool = (toolSlug, args, options) =>
  call("execute", { toolSlug, arguments: args }, options);
