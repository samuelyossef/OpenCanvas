import { test, beforeEach, afterEach } from "node:test";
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
const { callGeminiTextAPI } = await import("./gemini.js");
const { gmailToolDeclarations } = await import("./composioGmail.js");

const realFetch = globalThis.fetch;
let geminiReplies = [];
let geminiBodies = [];
let composioCalls = [];

beforeEach(() => {
  store.clear();
  window.localStorage.setItem("espaco-branco:gemini-api-key", "AIza-test-key-1234567890");
  setComposioApiKey("ak_test_key_1234567890");
  setGmailChatEnabled(true);
  geminiReplies = [];
  geminiBodies = [];
  composioCalls = [];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes("generativelanguage")) {
      geminiBodies.push(JSON.parse(init.body));
      const reply = geminiReplies.shift();
      return { ok: true, status: 200, json: async () => reply };
    }
    if (String(url).includes("/api/composio")) {
      composioCalls.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ data: { messages: [{ id: "m1", subject: "Oi" }] }, error: null }) };
    }
    throw new Error(`unexpected fetch ${url}`);
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const callPart = (name, args) => ({ functionCall: { name, args } });
const textReply = (text) => ({ candidates: [{ content: { parts: [{ text }] } }] });
const callReply = (...parts) => ({ candidates: [{ content: { role: "model", parts } }] });

test("a read runs by itself and the model answers with what it found", async () => {
  geminiReplies = [
    callReply(callPart("gmail_search_emails", { query: "is:unread", max_results: 3 })),
    textReply("Você tem 1 e-mail não lido: Oi."),
  ];
  const result = await callGeminiTextAPI({
    prompt: "Tem e-mail novo?",
    modelChoice: "Auto",
    appTools: gmailToolDeclarations(),
  });

  assert.equal(result.text, "Você tem 1 e-mail não lido: Oi.");
  assert.equal(result.pendingAction, null);
  assert.equal(composioCalls.length, 1);
  assert.equal(composioCalls[0].action, "execute");
  assert.equal(composioCalls[0].toolSlug, "GMAIL_FETCH_EMAILS");
  assert.deepEqual(composioCalls[0].arguments, { query: "is:unread", max_results: 3 });

  // The second request carries the Gmail result back to the model under the same function name.
  const second = geminiBodies[1].contents.at(-1);
  assert.equal(second.role, "user");
  assert.equal(second.parts[0].functionResponse.name, "gmail_search_emails");
  assert.equal(second.parts[0].functionResponse.response.result.messages[0].subject, "Oi");
  assert.ok(result.agentTrace.some((step) => step.title === "Gmail (Composio): gmail_search_emails"));
});

test("a send stops for confirmation: nothing runs until the person approves", async () => {
  geminiReplies = [
    callReply(callPart("gmail_send_email", { to: "ana@example.com", subject: "Reunião", body: "Terça?" })),
  ];
  const result = await callGeminiTextAPI({
    prompt: "Manda um e-mail pra Ana perguntando sobre terça",
    modelChoice: "Auto",
    appTools: gmailToolDeclarations(),
  });

  assert.equal(geminiBodies.length, 1, "no follow-up request is made");
  assert.equal(composioCalls.length, 0, "Composio is not called before confirmation");
  assert.equal(result.pendingAction.status, "pending");
  assert.equal(result.pendingAction.slug, "GMAIL_SEND_EMAIL");
  assert.equal(result.pendingAction.args.recipient_email, "ana@example.com");
  assert.match(result.pendingAction.summary, /ana@example\.com/);
});

test("without the Gmail switch the request carries no function declarations", async () => {
  setGmailChatEnabled(false);
  geminiReplies = [textReply("Oi")];
  await callGeminiTextAPI({ prompt: "oi", modelChoice: "Auto", appTools: null });
  assert.equal(geminiBodies[0].tools, undefined);
});

test("OpenRouter gets the Gmail functions as JSON Schema and the results as tool messages", async () => {
  const { toOpenRouterBody } = await import("./openrouter.js");
  const raw = {
    role: "assistant",
    content: null,
    tool_calls: [{ id: "call_1", type: "function", function: { name: "gmail_read_email", arguments: "{\"message_id\":\"m1\"}" } }],
  };
  const payload = {
    systemInstruction: { parts: [{ text: "sistema" }] },
    contents: [
      { role: "user", parts: [{ text: "Abre o e-mail m1" }] },
      { role: "model", parts: [{ functionCall: { name: "gmail_read_email", args: { message_id: "m1" } }, openrouterMessage: raw }] },
      { role: "user", parts: [{ functionResponse: { name: "gmail_read_email", response: { result: { subject: "Oi" } } } }] },
    ],
    tools: [{ functionDeclarations: gmailToolDeclarations() }],
  };
  const body = toOpenRouterBody(payload, "openrouter/auto", {});
  const fn = body.tools.find((t) => t.function.name === "gmail_send_email").function;
  assert.equal(fn.parameters.type, "object");
  assert.deepEqual(fn.parameters.required, ["to", "subject", "body"]);

  const tool = body.messages.find((m) => m.role === "tool");
  assert.equal(tool.tool_call_id, "call_1");
  assert.equal(JSON.parse(tool.content).result.subject, "Oi");
  assert.ok(body.messages.some((m) => m.role === "assistant" && m.tool_calls?.[0]?.id === "call_1"));
});

test("an e-mail request with Gmail on keeps the Gmail functions even when web search would be automatic", async () => {
  geminiReplies = [textReply("Pronto.")];
  await callGeminiTextAPI({
    prompt: "Quais são os e-mails de hoje sobre o preço do dólar?",
    modelChoice: "Auto",
    appTools: gmailToolDeclarations(),
    decisionInsights: { needsLiveWeb: true },
  });
  const tools = geminiBodies[0].tools;
  assert.equal(tools.length, 1);
  assert.ok(tools[0].functionDeclarations.some((f) => f.name === "gmail_search_emails"));
  assert.equal(tools.some((t) => t.google_search), false);
});

test("an explicit search toggle still wins over Gmail", async () => {
  geminiReplies = [textReply("ok")];
  await callGeminiTextAPI({ prompt: "cotação do dólar", modelChoice: "Auto", search: true, appTools: gmailToolDeclarations() });
  const tools = geminiBodies[0].tools;
  assert.ok(tools.some((t) => t.google_search));
  assert.equal(tools.some((t) => t.functionDeclarations), false);
});

test("a model that keeps asking for Gmail gets one text-only answer, not an empty reply", async () => {
  const again = callReply(callPart("gmail_search_emails", { query: "reunião", max_results: 10 }));
  geminiReplies = [again, again, again, again, again, textReply("Achei 2 e-mails sobre reunião: ...")];
  const result = await callGeminiTextAPI({
    prompt: "Mostra os assuntos dos e-mails sobre reunião",
    modelChoice: "Auto",
    appTools: gmailToolDeclarations(),
  });
  assert.equal(result.text, "Achei 2 e-mails sobre reunião: ...");
  assert.equal(composioCalls.length, 1, "identical calls run once and the result is reused");
  assert.equal(geminiBodies.length, 6);
  assert.equal(geminiBodies[5].toolConfig.functionCallingConfig.mode, "NONE");
});

test("with Gmail on, the request tells the model it can read the mailbox", async () => {
  geminiReplies = [textReply("ok")];
  await callGeminiTextAPI({ prompt: "minha caixa de entrada tem algo?", modelChoice: "Auto", appTools: gmailToolDeclarations() });
  const system = geminiBodies[0].systemInstruction.parts.map((p) => p.text).join("\n");
  assert.match(system, /gmail_search_emails/);
  assert.match(system, /Nunca diga que não tem acesso/);
});
