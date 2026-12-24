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

const { setComposioApiKey } = await import("../config/apiKey.js");
const { setAppsChatEnabled } = await import("../config/composioPrefs.js");
const {
  appChatTools,
  appToolDeclarations,
  classifyTool,
  prepareAppCall,
  pendingAppAction,
  nextAppStep,
  runAppRead,
  runConfirmedAppAction,
  limitResult,
  normalizeArgs,
} = await import("./composioApps.js");

beforeEach(() => {
  store.clear();
});

test("the app tools are offered only with a Composio key and the chat switch on", () => {
  assert.equal(appChatTools(), null);
  setComposioApiKey("ak_test_key_1234567890");
  assert.equal(appChatTools(), null, "key alone is not enough");
  setAppsChatEnabled(true);
  assert.deepEqual(appChatTools().map((t) => t.name), ["app_search_tools", "app_run_tool"]);
  setAppsChatEnabled(false);
  assert.equal(appChatTools(), null);
});

test("declarations never expose internal fields", () => {
  for (const decl of appToolDeclarations()) {
    assert.deepEqual(Object.keys(decl).sort(), ["description", "name", "parameters"]);
  }
});

test("read verbs make a read; change verbs and unknown verbs make a write", () => {
  assert.equal(classifyTool("GMAIL_FETCH_EMAILS"), "read");
  assert.equal(classifyTool("GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID"), "read");
  assert.equal(classifyTool("GITHUB_LIST_REPOS_FOR_USER"), "read");
  assert.equal(classifyTool("GOOGLECALENDAR_EVENTS_LIST"), "read");
  assert.equal(classifyTool("GOOGLESHEETS_BATCH_GET"), "read");
  assert.equal(classifyTool("GMAIL_CREATE_EMAIL_DRAFT"), "write");
  assert.equal(classifyTool("GMAIL_SEND_EMAIL"), "write");
  assert.equal(classifyTool("GOOGLESHEETS_BATCH_UPDATE"), "write");
  assert.equal(classifyTool("SLACK_SEND_MESSAGE"), "write");
  // A read word does not make a change safe.
  assert.equal(classifyTool("SLACK_LIST_AND_DELETE_CHANNEL"), "write");
  // Unknown verbs are treated as changes.
  assert.equal(classifyTool("NOTION_FROBNICATE_PAGE"), "write");
});

test("a search takes a query and an optional toolkit; bad input is rejected", () => {
  assert.deepEqual(prepareAppCall("app_search_tools", { query: "  unread mail " }), {
    kind: "read",
    name: "app_search_tools",
    action: "search",
    query: "unread mail",
    toolkits: undefined,
  });
  assert.deepEqual(prepareAppCall("app_search_tools", { query: "issues", toolkit: "github" }).toolkits, ["github"]);
  assert.throws(() => prepareAppCall("app_search_tools", { query: "  " }), /query is required/);
  assert.throws(() => prepareAppCall("app_search_tools", { query: "x", toolkit: "git hub!" }), /toolkit is invalid/);
});

test("a run reads its arguments from JSON text and rejects anything that is not an object", () => {
  const read = prepareAppCall("app_run_tool", { tool_slug: "GITHUB_LIST_REPOS", arguments_json: '{"per_page":5}' });
  assert.equal(read.kind, "read");
  assert.equal(read.slug, "GITHUB_LIST_REPOS");
  assert.deepEqual(read.args, { per_page: 5 });

  assert.deepEqual(prepareAppCall("app_run_tool", { tool_slug: "GITHUB_LIST_REPOS" }).args, {});
  assert.throws(() => prepareAppCall("app_run_tool", { tool_slug: "GITHUB_LIST_REPOS", arguments_json: "[1]" }), /must be an object/);
  assert.throws(() => prepareAppCall("app_run_tool", { tool_slug: "GITHUB_LIST_REPOS", arguments_json: "{oops" }), /not valid JSON/);
  assert.throws(() => prepareAppCall("app_run_tool", { tool_slug: "bad slug;drop" }), /tool_slug is invalid/);
});

test("a change gets a confirmation summary with the tool and its arguments", () => {
  const write = prepareAppCall("app_run_tool", {
    tool_slug: "GMAIL_SEND_EMAIL",
    arguments_json: JSON.stringify({ recipient_email: "ana@example.com", subject: "Oi" }),
  });
  assert.equal(write.kind, "write");
  assert.match(write.summary, /GMAIL_SEND_EMAIL/);
  assert.match(write.summary, /ana@example\.com/);
});

test("a very long change summary is cut", () => {
  const big = { body: "x".repeat(3000) };
  const write = prepareAppCall("app_run_tool", { tool_slug: "NOTION_CREATE_PAGE", arguments_json: JSON.stringify(big) });
  assert.ok(write.summary.length < 700);
});

test("nextAppStep stops for a valid change, answers reads, and is done with no calls", () => {
  assert.deepEqual(nextAppStep([{ text: "oi" }]), { kind: "done" });

  const read = nextAppStep([{ functionCall: { name: "app_run_tool", args: { tool_slug: "GMAIL_FETCH_EMAILS" } } }]);
  assert.equal(read.kind, "answer");
  assert.equal(read.calls.length, 1);

  const step = nextAppStep(
    [{ functionCall: { name: "app_run_tool", args: { tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments_json: '{"recipient_email":"bia@example.com","subject":"Oi"}' } } }],
    "id-1"
  );
  assert.equal(step.kind, "confirm");
  assert.equal(step.pendingAction.id, "id-1");
  assert.equal(step.pendingAction.status, "pending");
  assert.equal(step.pendingAction.slug, "GMAIL_CREATE_EMAIL_DRAFT");
});

test("an invalid change is not confirmed; it goes back to the model as an error", () => {
  const step = nextAppStep([{ functionCall: { name: "app_run_tool", args: { tool_slug: "GMAIL_SEND_EMAIL", arguments_json: "{oops" } } }]);
  assert.equal(step.kind, "answer");
  assert.throws(() => pendingAppAction({ name: "app_run_tool", args: { tool_slug: "GMAIL_FETCH_EMAILS" } }, "x"), /not a write action/);
});

test("runAppRead never executes a change", async () => {
  let ran = false;
  const out = await runAppRead(
    { name: "app_run_tool", args: { tool_slug: "GMAIL_SEND_EMAIL", arguments_json: '{"recipient_email":"bia@example.com","subject":"Oi"}' } },
    { execute: async () => ((ran = true), { data: {} }) }
  );
  assert.equal(ran, false);
  assert.match(out.error, /needs the person's confirmation/);
});

test("runAppRead searches and returns the results without sending a Composio execute", async () => {
  const seen = [];
  const out = await runAppRead(
    { name: "app_search_tools", args: { query: "github issues", toolkit: "github" } },
    {
      search: async (query, toolkits) => (seen.push([query, toolkits]), [{ tool_slug: "GITHUB_LIST_ISSUES" }]),
      execute: async () => {
        throw new Error("must not execute on a search");
      },
    }
  );
  assert.deepEqual(seen, [["github issues", ["github"]]]);
  assert.deepEqual(out.result.results, [{ tool_slug: "GITHUB_LIST_ISSUES" }]);
});

test("runAppRead maps a read to its Composio execute and reports errors", async () => {
  const ok = await runAppRead(
    { name: "app_run_tool", args: { tool_slug: "GITHUB_LIST_ISSUES", arguments_json: '{"repo":"x"}' } },
    { execute: async (slug, args) => ({ data: { slug, args }, error: null }) }
  );
  assert.deepEqual(ok.result, { slug: "GITHUB_LIST_ISSUES", args: { repo: "x" } });

  const failed = await runAppRead(
    { name: "app_run_tool", args: { tool_slug: "GITHUB_LIST_ISSUES" } },
    { execute: async () => ({ data: null, error: "not connected" }) }
  );
  assert.equal(failed.error, "not connected");

  const thrown = await runAppRead(
    { name: "app_run_tool", args: { tool_slug: "GITHUB_LIST_ISSUES" } },
    {
      execute: async () => {
        throw new Error("network down");
      },
    }
  );
  assert.equal(thrown.error, "network down");
});

test("a confirmed change runs its Composio action and surfaces errors", async () => {
  const action = { slug: "SLACK_SEND_MESSAGE", args: { channel: "C1", text: "oi" } };
  const seen = [];
  await runConfirmedAppAction(action, { execute: async (slug, args) => (seen.push([slug, args]), { successful: true }) });
  assert.deepEqual(seen, [["SLACK_SEND_MESSAGE", { channel: "C1", text: "oi" }]]);

  await assert.rejects(
    runConfirmedAppAction(action, { execute: async () => ({ error: "channel not found" }) }),
    /channel not found/
  );
});

test("a confirmed change Composio reports as not successful is an error, not a silent success", async () => {
  const action = { slug: "GMAIL_SEND_EMAIL", args: {} };
  await assert.rejects(
    runConfirmedAppAction(action, { execute: async () => ({ data: null, error: null, successful: false }) }),
    /did not succeed/
  );
});

test("a long message list keeps the count and a compact list the model can read", () => {
  const messages = Array.from({ length: 30 }, (_, i) => ({
    messageId: `m${i}`,
    threadId: `t${i}`,
    subject: `Assunto ${i}`,
    sender: "ana@example.com",
    messageTimestamp: "2026-12-23T10:00:00Z",
    snippet: "s".repeat(500),
    payload: { body: "b".repeat(5000) },
  }));
  const out = limitResult({ messages });
  assert.equal(out.count, 30);
  assert.ok(out.shown > 0 && out.shown <= 30, "as many messages as fit are listed");
  assert.equal(out.messages.length, out.shown);
  assert.equal(out.messages[0].id, "m0");
  assert.equal(out.messages[0].payload, undefined);
  assert.ok(out.messages[0].snippet.length <= 200);
  assert.ok(!out.truncated, "the compact list fits without cutting the JSON");
});

test("a huge result that is not a list is cut before going back to the model", () => {
  const out = limitResult({ text: "x".repeat(20000) });
  assert.equal(out.truncated, true);
  assert.ok(out.text.length <= 8000);
});

test("an e-mail action gets its recipient as recipient_email, whatever name the model used", () => {
  const sent = normalizeArgs("GMAIL_SEND_EMAIL", { to: "ana@example.com", subject: "Oi", body: "x" });
  assert.equal(sent.recipient_email, "ana@example.com");
  assert.equal(sent.to, undefined);
  assert.equal(normalizeArgs("GMAIL_CREATE_EMAIL_DRAFT", { recipient: "bia@example.com" }).recipient_email, "bia@example.com");
  assert.equal(normalizeArgs("GMAIL_SEND_EMAIL", { recipient_email: "c@example.com" }).recipient_email, "c@example.com");
});

test("an e-mail action without a valid recipient is refused before any confirmation", () => {
  assert.throws(() => normalizeArgs("GMAIL_CREATE_EMAIL_DRAFT", { subject: "Oi" }), /recipient_email is required/);
  assert.throws(() => normalizeArgs("GMAIL_SEND_EMAIL", { to: "não é email" }), /not an e-mail address/);
  const step = nextAppStep([{ functionCall: { name: "app_run_tool", args: { tool_slug: "GMAIL_CREATE_EMAIL_DRAFT", arguments_json: '{"subject":"Oi"}' } } }]);
  assert.equal(step.kind, "answer", "no confirmation card without a recipient");
});

test("other apps keep their arguments as they are", () => {
  assert.deepEqual(normalizeArgs("SLACK_SEND_MESSAGE", { to: "C1", text: "oi" }), { to: "C1", text: "oi" });
});
