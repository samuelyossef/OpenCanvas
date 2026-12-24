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
const { setAppsChatEnabled } = await import("../config/composioPrefs.js");
const { callGeminiTextAPI } = await import("./gemini.js");
const { appToolDeclarations, appChatTools } = await import("./composioApps.js");

const realFetch = globalThis.fetch;
let geminiReplies = [];
let geminiBodies = [];
let composioCalls = [];

beforeEach(() => {
  store.clear();
  window.localStorage.setItem("espaco-branco:gemini-api-key", "AIza-test-key-1234567890");
  setComposioApiKey("ak_test_key_1234567890");
  setAppsChatEnabled(true);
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
      const body = JSON.parse(init.body);
      composioCalls.push(body);
      if (body.action === "search") {
        return { ok: true, status: 200, json: async () => ({ results: [{ tool_slug: "GMAIL_FETCH_EMAILS" }], error: null }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { messages: [{ id: "m1", subject: "Oi" }] }, error: null, successful: true }),
      };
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

test("a read runs by itself: search, then run, then the model answers with what it found", async () => {
  geminiReplies = [
    callReply(callPart("app_search_tools", { query: "list unread emails" })),
    callReply(callPart("app_run_tool", { tool_slug: "GMAIL_FETCH_EMAILS", arguments_json: '{"query":"is:unread","max_results":3}' })),
    textReply("Você tem 1 e-mail não lido, de Oi."),
  ];
  const result = await callGeminiTextAPI({ prompt: "tenho e-mails não lidos?", modelChoice: "Auto", appTools: appToolDeclarations() });

  assert.equal(result.text, "Você tem 1 e-mail não lido, de Oi.");
  assert.equal(result.pendingAction, null);
  assert.deepEqual(composioCalls.map((c) => c.action), ["search", "execute"]);
  assert.equal(composioCalls[1].toolSlug, "GMAIL_FETCH_EMAILS");
  assert.deepEqual(composioCalls[1].arguments, { query: "is:unread", max_results: 3 });
  // The result goes back under the same function name.
  assert.equal(geminiBodies[2].contents.at(-1).parts[0].functionResponse.name, "app_run_tool");
  assert.ok(result.agentTrace.some((step) => step.title === "Apps conectados (Composio): app_run_tool"));
});

test("a change stops for confirmation: nothing runs until the person approves", async () => {
  geminiReplies = [
    callReply(
      callPart("app_run_tool", {
        tool_slug: "GMAIL_SEND_EMAIL",
        arguments_json: JSON.stringify({ recipient_email: "ana@example.com", subject: "Reunião", body: "Terça?" }),
      })
    ),
  ];
  const result = await callGeminiTextAPI({
    prompt: "Manda um e-mail pra Ana perguntando sobre terça",
    modelChoice: "Auto",
    appTools: appToolDeclarations(),
  });

  assert.equal(geminiBodies.length, 1, "no follow-up request is made");
  assert.equal(composioCalls.length, 0, "Composio is not called before confirmation");
  assert.equal(result.pendingAction.status, "pending");
  assert.equal(result.pendingAction.slug, "GMAIL_SEND_EMAIL");
  assert.equal(result.pendingAction.args.recipient_email, "ana@example.com");
  assert.match(result.pendingAction.summary, /GMAIL_SEND_EMAIL/);
});

test("without the chat switch the request carries no function declarations", () => {
  setAppsChatEnabled(false);
  assert.equal(appChatTools(), null);
});

test("OpenRouter gets the app functions as JSON Schema and the results as tool messages", async () => {
  const { toOpenRouterBody } = await import("./openrouter.js");
  const raw = {
    role: "assistant",
    content: null,
    tool_calls: [{ id: "call_1", type: "function", function: { name: "app_run_tool", arguments: '{"tool_slug":"GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID"}' } }],
  };
  const payload = {
    systemInstruction: { parts: [{ text: "sistema" }] },
    contents: [
      { role: "user", parts: [{ text: "Abre o e-mail m1" }] },
      { role: "model", parts: [{ functionCall: { name: "app_run_tool", args: { tool_slug: "GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID" } }, openrouterMessage: raw }] },
      { role: "user", parts: [{ functionResponse: { name: "app_run_tool", response: { result: { subject: "Oi" } } } }] },
    ],
    tools: [{ functionDeclarations: appToolDeclarations() }],
  };
  const body = toOpenRouterBody(payload, "openrouter/auto", {});
  const fn = body.tools.find((t) => t.function.name === "app_run_tool").function;
  assert.equal(fn.parameters.type, "object");
  assert.deepEqual(fn.parameters.required, ["tool_slug"]);

  const tool = body.messages.find((m) => m.role === "tool");
  assert.equal(tool.tool_call_id, "call_1");
  assert.equal(JSON.parse(tool.content).result.subject, "Oi");
  assert.ok(body.messages.some((m) => m.role === "assistant" && m.tool_calls?.[0]?.id === "call_1"));
});

test("an app request with the switch on keeps the app functions even when web search would be automatic", async () => {
  geminiReplies = [textReply("Pronto.")];
  await callGeminiTextAPI({
    prompt: "Quais são os e-mails de hoje sobre o preço do dólar?",
    modelChoice: "Auto",
    appTools: appToolDeclarations(),
    decisionInsights: { needsLiveWeb: true },
  });
  const tools = geminiBodies[0].tools;
  assert.equal(tools.length, 1);
  assert.ok(tools[0].functionDeclarations.some((f) => f.name === "app_search_tools"));
  assert.equal(tools.some((t) => t.google_search), false);
});

test("an explicit search toggle still wins over the apps", async () => {
  geminiReplies = [textReply("ok")];
  await callGeminiTextAPI({ prompt: "cotação do dólar", modelChoice: "Auto", search: true, appTools: appToolDeclarations() });
  const tools = geminiBodies[0].tools;
  assert.ok(tools.some((t) => t.google_search));
  assert.equal(tools.some((t) => t.functionDeclarations), false);
});

test("a model that keeps asking for tools gets one text-only answer, not an empty reply", async () => {
  const again = callReply(callPart("app_search_tools", { query: "emails about meeting" }));
  geminiReplies = [again, again, again, again, again, textReply("Achei 2 e-mails sobre reunião: ...")];
  const result = await callGeminiTextAPI({
    prompt: "Mostra os assuntos dos e-mails sobre reunião",
    modelChoice: "Auto",
    appTools: appToolDeclarations(),
  });
  assert.equal(result.text, "Achei 2 e-mails sobre reunião: ...");
  assert.equal(composioCalls.length, 1, "identical calls run once and the result is reused");
  assert.equal(geminiBodies.length, 6);
  assert.equal(geminiBodies[5].toolConfig.functionCallingConfig.mode, "NONE");
});

test("with apps on, the request tells the model which tools reach the apps", async () => {
  geminiReplies = [textReply("ok")];
  await callGeminiTextAPI({ prompt: "minha caixa de entrada tem algo?", modelChoice: "Auto", appTools: appToolDeclarations() });
  const system = geminiBodies[0].systemInstruction.parts.map((p) => p.text).join("\n");
  assert.match(system, /app_search_tools/);
  assert.match(system, /Nunca diga que não tem acesso/);
});
