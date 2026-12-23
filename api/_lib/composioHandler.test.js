import { test } from "node:test";
import assert from "node:assert/strict";
import { handleComposio, sanitizeMessage } from "./composioHandler.js";

const KEY = "ak_test1234567890";
const USER = "user_abcdef12";

function fakeClient(overrides = {}) {
  const calls = [];
  const session = {
    toolkits: async () => ({
      items: [
        { slug: "gmail", name: "Gmail", isNoAuth: false, connection: { isActive: true, connectedAccount: { status: "ACTIVE", id: "c1" } } },
        { slug: "notion", name: "Notion", isNoAuth: false },
        { slug: "hackernews", name: "Hacker News", isNoAuth: true },
      ],
    }),
    authorize: async (toolkit, options) => {
      calls.push(["authorize", toolkit, options]);
      return { id: "r1", status: "INITIATED", redirectUrl: "https://connect.example/link" };
    },
    search: async (params) => {
      calls.push(["search", params]);
      return { success: true, error: null, results: [{ useCase: "send email", primaryToolSlugs: ["GMAIL_SEND_EMAIL"] }] };
    },
    execute: async (slug, args) => {
      calls.push(["execute", slug, args]);
      return { data: { ok: true }, error: null, logId: "log_1", resultType: "completed" };
    },
    ...overrides,
  };
  return {
    calls,
    createClient: (apiKey) => ({
      create: async (userId) => {
        calls.push(["create", apiKey, userId]);
        return session;
      },
    }),
  };
}

const req = (body, headers = {}, method = "POST") => ({
  method,
  headers: { "x-composio-api-key": KEY, host: "app.example", ...headers },
  body,
});

test("rejects methods other than POST", async () => {
  const { createClient } = fakeClient();
  const res = await handleComposio(req({}, {}, "GET"), { createClient });
  assert.equal(res.status, 405);
});

test("requires the user's key in the header", async () => {
  const { createClient } = fakeClient();
  const res = await handleComposio(req({ action: "toolkits", userId: USER }, { "x-composio-api-key": "" }), { createClient });
  assert.equal(res.status, 401);
  assert.equal(res.body.error, "missing_key");
});

test("rejects a request from another origin", async () => {
  const { createClient } = fakeClient();
  const res = await handleComposio(
    req({ action: "toolkits", userId: USER }, { origin: "https://evil.example" }),
    { createClient },
  );
  assert.equal(res.status, 403);
});

test("accepts the same origin and forwarded host", async () => {
  const { createClient } = fakeClient();
  const res = await handleComposio(
    req({ action: "toolkits", userId: USER }, { origin: "https://app.example", "x-forwarded-host": "app.example" }),
    { createClient },
  );
  assert.equal(res.status, 200);
});

test("validates action and user id", async () => {
  const { createClient } = fakeClient();
  assert.equal((await handleComposio(req({ action: "nope", userId: USER }), { createClient })).body.error, "unknown_action");
  assert.equal((await handleComposio(req({ action: "toolkits", userId: "x" }), { createClient })).body.error, "invalid_user_id");
  assert.equal((await handleComposio(req("not json"), { createClient })).body.error, "invalid_json");
});

test("lists toolkits with connection state, using the key and user id from the request", async () => {
  const { createClient, calls } = fakeClient();
  const res = await handleComposio(req({ action: "toolkits", userId: USER }), { createClient });
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.items.map((i) => [i.slug, i.connected]),
    [["gmail", true], ["notion", false], ["hackernews", true]],
  );
  assert.deepEqual(calls[0], ["create", KEY, USER]);
});

test("passes search, cursor and the connected filter to the catalog and returns the next cursor", async () => {
  const seen = [];
  const { createClient } = fakeClient({
    toolkits: async (options) => {
      seen.push(options);
      return { items: [], cursor: "next_1" };
    },
  });
  const res = await handleComposio(
    req({ action: "toolkits", userId: USER, search: "  mail ", cursor: "c1", connectedOnly: true }),
    { createClient },
  );
  assert.equal(res.body.cursor, "next_1");
  await handleComposio(req({ action: "toolkits", userId: USER }), { createClient });
  assert.deepEqual(seen, [{ limit: 48, search: "mail", cursor: "c1", isConnected: true }, { limit: 48 }]);
});

test("authorize returns the Connect Link and validates the callback URL", async () => {
  const { createClient, calls } = fakeClient();
  const ok = await handleComposio(
    req({ action: "authorize", userId: USER, toolkit: "notion", callbackUrl: "https://app.example/settings" }),
    { createClient },
  );
  assert.equal(ok.body.redirectUrl, "https://connect.example/link");
  assert.deepEqual(calls.at(-1), ["authorize", "notion", { callbackUrl: "https://app.example/settings" }]);
  const bad = await handleComposio(
    req({ action: "authorize", userId: USER, toolkit: "notion", callbackUrl: "javascript:alert(1)" }),
    { createClient },
  );
  assert.equal(bad.body.error, "invalid_callback_url");
  const badToolkit = await handleComposio(req({ action: "authorize", userId: USER, toolkit: "no spaces" }), { createClient });
  assert.equal(badToolkit.body.error, "invalid_toolkit");
});

test("search and execute pass validated input to the session", async () => {
  const { createClient, calls } = fakeClient();
  const search = await handleComposio(req({ action: "search", userId: USER, query: "send an email", toolkits: ["gmail", "bad slug"] }), { createClient });
  assert.equal(search.body.results[0].primaryToolSlugs[0], "GMAIL_SEND_EMAIL");
  assert.deepEqual(calls.at(-1)[1], { query: "send an email", toolkits: ["gmail"] });
  const run = await handleComposio(req({ action: "execute", userId: USER, toolSlug: "GMAIL_FETCH_EMAILS", arguments: { max_results: 1 } }), { createClient });
  assert.equal(run.body.logId, "log_1");
  assert.equal(run.body.resultType, "completed");
  assert.deepEqual(calls.at(-1), ["execute", "GMAIL_FETCH_EMAILS", { max_results: 1 }]);
  const bad = await handleComposio(req({ action: "execute", userId: USER, toolSlug: "x; rm", arguments: {} }), { createClient });
  assert.equal(bad.body.error, "invalid_tool");
  const badArgs = await handleComposio(req({ action: "execute", userId: USER, toolSlug: "GMAIL_X", arguments: [1] }), { createClient });
  assert.equal(badArgs.body.error, "invalid_arguments");
});

test("maps Composio errors without echoing the key", async () => {
  const unauthorized = fakeClient({ toolkits: async () => { throw Object.assign(new Error(`bad key ${KEY}`), { status: 401 }); } });
  const res = await handleComposio(req({ action: "toolkits", userId: USER }), { createClient: unauthorized.createClient });
  assert.equal(res.status, 401);
  assert.equal(res.body.error, "invalid_key");
  assert.ok(!JSON.stringify(res.body).includes(KEY));

  const limited = fakeClient({ toolkits: async () => { throw Object.assign(new Error("slow down"), { status: 429 }); } });
  assert.equal((await handleComposio(req({ action: "toolkits", userId: USER }), { createClient: limited.createClient })).status, 429);

  const down = fakeClient({ toolkits: async () => { throw new Error("boom"); } });
  assert.equal((await handleComposio(req({ action: "toolkits", userId: USER }), { createClient: down.createClient })).status, 502);
});

test("a 403 is reported as forbidden with sanitized upstream detail and the failing step", async () => {
  const upstream = Object.assign(new Error(`scope missing for ${KEY}`), {
    statusCode: 403,
    code: "TS-SDK::API_ERROR",
    apiErrorCode: "SCOPE_MISSING",
    requestId: "req_123",
    possibleFixes: ["Enable Session management"],
    cause: new Error(`denied ${KEY}`),
  });
  const forbidden = fakeClient({ toolkits: async () => { throw upstream; } });
  const res = await handleComposio(req({ action: "toolkits", userId: USER }), { createClient: forbidden.createClient });
  assert.equal(res.status, 403);
  assert.equal(res.body.error, "forbidden");
  assert.equal(res.body.step, "toolkits");
  assert.equal(res.body.upstreamStatus, 403);
  assert.equal(res.body.apiErrorCode, "SCOPE_MISSING");
  assert.equal(res.body.requestId, "req_123");
  assert.deepEqual(res.body.possibleFixes, ["Enable Session management"]);
  assert.ok(!JSON.stringify(res.body).includes(KEY));
});

test("a rejected key while creating the session reports that step", async () => {
  const client = {
    createClient: () => ({
      create: async () => {
        throw Object.assign(new Error("Invalid API key"), { statusCode: 401, requestId: "req_9" });
      },
    }),
  };
  const res = await handleComposio(req({ action: "toolkits", userId: USER }), client);
  assert.equal(res.status, 401);
  assert.equal(res.body.error, "invalid_key");
  assert.equal(res.body.step, "create_session");
  assert.equal(res.body.requestId, "req_9");
});

test("sanitizeMessage hides the key and key-shaped tokens", () => {
  assert.equal(sanitizeMessage("failed with ak_abcdefghijkl and custom123", "custom123"), "failed with [removed] and [removed]");
});

test("reports the real API slug when Composio has no managed login for a toolkit", async () => {
  // Shape of the error the SDK raises for an API 400 (see the message pasted from the app).
  const apiBody = {
    message: "Composio does not manage auth for toolkit twitter and no auth config without required fields is available.",
    code: 4308,
    slug: "ToolRouterV2_NoManagedAuth",
    status: 400,
    request_id: "req_1",
  };
  const error = Object.assign(
    new Error(`400 ${JSON.stringify({ error: apiBody })}`),
    { name: "ComposioError", status: 400, apiErrorCode: 4308, details: apiBody },
  );
  const client = fakeClient({
    authorize: async () => {
      throw error;
    },
  });
  const result = await handleComposio(
    {
      method: "POST",
      headers: { "x-composio-api-key": KEY },
      body: { action: "authorize", userId: USER, toolkit: "twitter" },
    },
    { createClient: client.createClient },
  );
  assert.equal(result.status, 400);
  assert.equal(result.body.error, "composio_error");
  assert.equal(result.body.apiSlug, "ToolRouterV2_NoManagedAuth");
  assert.equal(result.body.upstreamStatus, 400);
  assert.equal(result.body.step, "authorize");
});

test("finds the API slug in the message text when the SDK gives no details", async () => {
  const message = '400 {"error":{"message":"x","code":4308,"slug":"ToolRouterV2_NoManagedAuth","status":400}}';
  const client = fakeClient({
    authorize: async () => {
      throw Object.assign(new Error(message), { status: 400 });
    },
  });
  const result = await handleComposio(
    { method: "POST", headers: { "x-composio-api-key": KEY }, body: { action: "authorize", userId: USER, toolkit: "twitter" } },
    { createClient: client.createClient },
  );
  assert.equal(result.body.apiSlug, "ToolRouterV2_NoManagedAuth");
});

test("passes the person's auth config id to the session only for the login step", async () => {
  const seen = [];
  const createClient = () => ({
    create: async (userId, config) => {
      seen.push(config);
      return fakeClient().createClient(KEY).create(userId);
    },
  });
  const body = { userId: USER, toolkit: "twitter", authConfigs: { twitter: "ac_abc123" } };
  const ok = await handleComposio({ method: "POST", headers: { "x-composio-api-key": KEY }, body: { action: "authorize", ...body } }, { createClient });
  assert.equal(ok.status, 200);
  assert.deepEqual(seen.at(-1), { authConfigs: { twitter: "ac_abc123" } });

  await handleComposio({ method: "POST", headers: { "x-composio-api-key": KEY }, body: { action: "toolkits", userId: USER, authConfigs: { twitter: "ac_abc123" } } }, { createClient });
  assert.equal(seen.at(-1), undefined);
});

test("rejects auth config values that are not ac_ ids", async () => {
  const client = fakeClient();
  for (const authConfigs of [{ twitter: "ak_secret_key_value" }, { "bad slug!": "ac_x1" }, { twitter: "ac_bad id" }, []]) {
    const result = await handleComposio(
      { method: "POST", headers: { "x-composio-api-key": KEY }, body: { action: "authorize", userId: USER, toolkit: "twitter", authConfigs } },
      { createClient: client.createClient },
    );
    assert.equal(result.status, 400, JSON.stringify(authConfigs));
    assert.equal(result.body.error, "invalid_auth_config");
  }
});

test("execute passes Composio's success flag through to the app", async () => {
  const { createClient } = fakeClient({
    execute: async () => ({ data: null, error: null, successful: false, logId: "log_9" }),
  });
  const run = await handleComposio(req({ action: "execute", userId: USER, toolSlug: "GMAIL_CREATE_EMAIL_DRAFT", arguments: {} }), { createClient });
  assert.equal(run.status, 200);
  assert.equal(run.body.successful, false);
});
