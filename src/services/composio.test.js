import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
};

const { setComposioApiKey, getComposioUserId } = await import("../config/apiKey.js");
const composio = await import("./composio.js");

beforeEach(() => store.clear());

const ok = (body) => async () => ({ ok: true, status: 200, json: async () => body });
const fail = (status, body) => async () => ({ ok: false, status, json: async () => body });

test("without a saved key it fails before any request", async () => {
  let called = false;
  await assert.rejects(
    composio.listComposioToolkits({}, { fetchImpl: async () => { called = true; } }),
    (e) => e.code === "missing_key",
  );
  assert.equal(called, false);
});

test("sends the key only in the header and a stable user id in the body", async () => {
  setComposioApiKey("ak_secret_1234567");
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 200, json: async () => ({ items: [{ slug: "gmail" }] }) };
  };
  const items = await composio.listComposioToolkits({ search: "mail" }, { fetchImpl });
  assert.deepEqual(items, { items: [{ slug: "gmail" }], cursor: null });
  assert.equal(seen.url, "/api/composio");
  assert.equal(seen.init.headers["x-composio-api-key"], "ak_secret_1234567");
  assert.ok(!seen.init.body.includes("ak_secret_1234567"));
  const body = JSON.parse(seen.init.body);
  assert.equal(body.action, "toolkits");
  assert.equal(body.search, "mail");
  assert.equal(body.userId, getComposioUserId());
  assert.match(body.userId, /^ob_[0-9a-f]{24}$/);
  assert.equal(getComposioUserId(), body.userId);
});

test("authorize returns the Connect Link", async () => {
  setComposioApiKey("ak_secret_1234567");
  const url = await composio.authorizeComposioToolkit("notion", { fetchImpl: ok({ redirectUrl: "https://connect.example/x" }) });
  assert.equal(url, "https://connect.example/x");
});

test("maps proxy errors to clear messages", async () => {
  setComposioApiKey("ak_secret_1234567");
  await assert.rejects(composio.listComposioToolkits({}, { fetchImpl: fail(401, { error: "invalid_key" }) }), (e) => e.code === "invalid_key" && e.status === 401);
  await assert.rejects(composio.listComposioToolkits({}, { fetchImpl: fail(404, null) }), (e) => e.code === "no_proxy");
  await assert.rejects(composio.listComposioToolkits({}, { fetchImpl: async () => { throw new TypeError("offline"); } }), (e) => e.code === "network");
});

test("shows what Composio reported next to the generic message, without the key", async () => {
  setComposioApiKey("ak_secret_1234567");
  await assert.rejects(
    composio.listComposioToolkits({}, {
      fetchImpl: fail(401, { error: "invalid_key", message: "Invalid API key", step: "create_session", upstreamStatus: 401, requestId: "req_9" }),
    }),
    (e) => {
      assert.equal(e.code, "invalid_key");
      assert.match(e.message, /HTTP 401/);
      assert.match(e.message, /create_session/);
      assert.match(e.message, /Invalid API key/);
      assert.match(e.message, /req_9/);
      assert.ok(!e.message.includes("ak_secret_1234567"));
      return true;
    },
  );
  await assert.rejects(
    composio.listComposioToolkits({}, { fetchImpl: fail(403, { error: "forbidden", message: "no scope", upstreamStatus: 403 }) }),
    (e) => e.code === "forbidden" && /no scope/.test(e.message),
  );
});

test("explains a toolkit without Composio-managed login instead of the raw upstream message", async () => {
  const { t } = await import("../i18n/index.js");
  setComposioApiKey("ak_secret_1234567");
  const body = {
    error: "composio_error",
    apiSlug: "ToolRouterV2_NoManagedAuth",
    apiErrorCode: "4308",
    step: "authorize",
    upstreamStatus: 400,
    message: "Composio does not manage auth for toolkit twitter",
  };
  await assert.rejects(
    composio.authorizeComposioToolkit("twitter", { fetchImpl: fail(400, body) }),
    (e) => e.code === "composio_error" && e.message.startsWith(t("composio.err.noManagedAuth")),
  );
});

test("recognizes a no-managed-auth refusal by its message text alone", async () => {
  const { isNoManagedAuth } = composio;
  assert.equal(isNoManagedAuth({ message: "Composio does not manage auth for toolkit twitter" }), true);
  assert.equal(isNoManagedAuth({ apiSlug: "ToolRouterV2_NoManagedAuth" }), true);
  assert.equal(isNoManagedAuth({ apiSlug: "OTHER", message: "forbidden" }), false);
});

test("sends the person's auth config id only in the login request", async () => {
  setComposioApiKey("ak_secret_1234567");
  let sent;
  const fetchImpl = async (url, init) => {
    sent = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ redirectUrl: "https://connect.example/x" }) };
  };
  await composio.authorizeComposioToolkit("twitter", { authConfigId: "ac_abc123", fetchImpl });
  assert.deepEqual(sent.authConfigs, { twitter: "ac_abc123" });
  await composio.authorizeComposioToolkit("twitter", { fetchImpl });
  assert.equal(sent.authConfigs, undefined);
});

test("flags a refusal for a toolkit without managed login so the panel can ask for an auth config", async () => {
  setComposioApiKey("ak_secret_1234567");
  await assert.rejects(
    composio.authorizeComposioToolkit("twitter", {
      fetchImpl: fail(400, { error: "composio_error", apiSlug: "ToolRouterV2_NoManagedAuth", message: "x" }),
    }),
    (e) => e.noManagedAuth === true,
  );
  assert.equal(composio.isComposioAuthConfigId("ac_abc-123_X"), true);
  assert.equal(composio.isComposioAuthConfigId("ak_abc"), false);
});
