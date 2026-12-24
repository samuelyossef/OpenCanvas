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
const { setGmailChatEnabled } = await import("../config/composioPrefs.js");
const gmail = await import("./composioGmail.js");

beforeEach(() => {
  store.clear();
});

test("Gmail tools are offered only with a Composio key and the chat switch on", () => {
  assert.equal(gmail.gmailChatTools(), null);
  setGmailChatEnabled(true);
  assert.equal(gmail.gmailChatTools(), null, "no key yet");
  setComposioApiKey("ak_test_key_1234567890");
  const names = gmail.gmailChatTools().map((tool) => tool.name);
  assert.deepEqual(names, ["gmail_search_emails", "gmail_read_email", "gmail_create_draft", "gmail_send_email"]);
  assert.equal(gmail.gmailChatTools()[0].slug, undefined, "declarations do not leak Composio slugs");
});

test("reads and writes are classified; unknown names are not offered", () => {
  assert.equal(gmail.callKind("gmail_search_emails"), "read");
  assert.equal(gmail.callKind("gmail_read_email"), "read");
  assert.equal(gmail.callKind("gmail_send_email"), "write");
  assert.equal(gmail.callKind("gmail_create_draft"), "write");
  assert.equal(gmail.callKind("GMAIL_DELETE_EVERYTHING"), null);
});

test("search clamps max_results and maps to Composio arguments", () => {
  const big = gmail.prepareGmailCall("gmail_search_emails", { query: " from:ana ", max_results: 99 });
  assert.equal(big.slug, "GMAIL_FETCH_EMAILS");
  assert.deepEqual(big.args, { query: "from:ana", max_results: 10 });
  const dflt = gmail.prepareGmailCall("gmail_search_emails", { query: "is:unread" });
  assert.equal(dflt.args.max_results, 5);
});

test("search and read reject empty or malformed arguments", () => {
  assert.throws(() => gmail.prepareGmailCall("gmail_search_emails", { query: "  " }), /query is required/);
  assert.throws(() => gmail.prepareGmailCall("gmail_read_email", { message_id: "../etc" }), /invalid/);
});

test("send validates the address and builds the confirmation summary", () => {
  const prepared = gmail.prepareGmailCall("gmail_send_email", {
    to: "ana@example.com",
    subject: "Reunião",
    body: "Oi, podemos terça?",
  });
  assert.equal(prepared.kind, "write");
  assert.equal(prepared.slug, "GMAIL_SEND_EMAIL");
  assert.deepEqual(prepared.args, {
    recipient_email: "ana@example.com",
    subject: "Reunião",
    body: "Oi, podemos terça?",
  });
  assert.match(prepared.summary, /ana@example\.com/);
  assert.match(prepared.summary, /Reunião/);
  assert.throws(
    () => gmail.prepareGmailCall("gmail_send_email", { to: "ana; bcc@evil.com", subject: "x", body: "y" }),
    /not an email address/,
  );
});

test("nextGmailStep stops for a valid write and answers reads otherwise", () => {
  const write = [{ functionCall: { name: "gmail_send_email", args: { to: "a@b.co", subject: "s", body: "b" } } }];
  const step = gmail.nextGmailStep(write, "app-1");
  assert.equal(step.kind, "confirm");
  assert.equal(step.pendingAction.id, "app-1");
  assert.equal(step.pendingAction.status, "pending");

  const read = [{ functionCall: { name: "gmail_search_emails", args: { query: "x" } } }];
  assert.equal(gmail.nextGmailStep(read).kind, "answer");
  assert.equal(gmail.nextGmailStep([{ text: "oi" }]).kind, "done");
});

test("an invalid write is not confirmed; it goes back to the model as an error", () => {
  const bad = [{ functionCall: { name: "gmail_send_email", args: { to: "nope", subject: "s", body: "b" } } }];
  const step = gmail.nextGmailStep(bad);
  assert.equal(step.kind, "answer");
  return gmail.runGmailRead(step.calls[0], { execute: async () => assert.fail("must not execute") }).then((out) => {
    assert.match(out.error, /not an email address/);
  });
});

test("runGmailRead never executes a write", async () => {
  let executed = false;
  const out = await gmail.runGmailRead(
    { name: "gmail_send_email", args: { to: "a@b.co", subject: "s", body: "b" } },
    { execute: async () => (executed = true) },
  );
  assert.equal(executed, false);
  assert.match(out.error, /confirmation/);
});

test("runGmailRead maps the read, returns data, and reports Composio errors", async () => {
  const seen = [];
  const execute = async (slug, args) => {
    seen.push([slug, args]);
    return { data: { messages: [{ id: "m1" }] }, error: null };
  };
  const ok = await gmail.runGmailRead({ name: "gmail_search_emails", args: { query: "is:unread" } }, { execute });
  assert.deepEqual(seen[0], ["GMAIL_FETCH_EMAILS", { query: "is:unread", max_results: 5 }]);
  assert.deepEqual(ok.result, { count: 1, messages: [{ id: "m1" }] });

  const failed = await gmail.runGmailRead(
    { name: "gmail_read_email", args: { message_id: "m1" } },
    { execute: async () => ({ data: null, error: "not connected" }) },
  );
  assert.deepEqual(failed, { error: "not connected" });
});

test("large results are cut before going back to the model", () => {
  const big = { text: "x".repeat(20000) };
  const limited = gmail.limitResult(big);
  assert.equal(limited.truncated, true);
  assert.equal(limited.text.length, 8000);
  assert.deepEqual(gmail.limitResult({ a: 1 }), { a: 1 });
});

test("a confirmed write runs its Composio action and surfaces errors", async () => {
  const action = { slug: "GMAIL_SEND_EMAIL", args: { recipient_email: "a@b.co", subject: "s", body: "b" } };
  const calls = [];
  await gmail.runConfirmedGmailAction(action, { execute: async (slug, args) => (calls.push([slug, args]), { data: {} }) });
  assert.deepEqual(calls[0], ["GMAIL_SEND_EMAIL", action.args]);
  await assert.rejects(
    gmail.runConfirmedGmailAction(action, { execute: async () => ({ error: "quota" }) }),
    /quota/,
  );
});

test("a confirmed write Composio reports as not successful is an error, not a silent success", async () => {
  const action = { slug: "GMAIL_CREATE_EMAIL_DRAFT", args: { recipient_email: "a@b.co", subject: "s", body: "b" } };
  await assert.rejects(
    gmail.runConfirmedGmailAction(action, { execute: async () => ({ data: null, error: null, successful: false }) }),
    /did not succeed/,
  );
  const ok = await gmail.runConfirmedGmailAction(action, { execute: async () => ({ data: {}, successful: true }) });
  assert.equal(ok.successful, true);
});

test("a long mailbox search keeps the count and a compact list the model can read", () => {
  const messages = Array.from({ length: 10 }, (_, i) => ({
    messageId: `m${i}`,
    threadId: `t${i}`,
    subject: `Reunião ${i}`,
    sender: "ana@example.com",
    messageTimestamp: "2026-12-23T10:00:00Z",
    snippet: "x".repeat(5000),
    messageText: "y".repeat(20000),
  }));
  const limited = gmail.limitResult({ messages, nextPageToken: "p2" });
  assert.equal(limited.truncated, undefined, "not cut");
  assert.equal(limited.count, 10);
  assert.equal(limited.messages[3].subject, "Reunião 3");
  assert.equal(limited.messages[3].messageText, undefined, "full body is not sent");
  assert.equal(limited.messages[3].snippet.length, 200);
  assert.equal(limited.nextPageToken, "p2");
});
