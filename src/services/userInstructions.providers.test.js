// Instruções personalizadas chegam como instrução de sistema nos dois provedores.
// fetch is replaced by a simulator: the test inspects the request body, with no network.
import test from "node:test";
import assert from "node:assert/strict";

function createLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  };
}

const RULE = "Sempre me chame de Sam no início de cada resposta";
const GEMINI_KEY = "espaco-branco:gemini-api-key";
const OR_KEY = "espaco-branco:openrouter-api-key";

// Respostas simuladas: Gemini devolve candidato de texto; OpenRouter, mensagem do assistente.
function installFakeFetch(calls) {
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), body });
    const json = (data) => ({ ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) });
    if (String(url).includes("generativelanguage")) {
      return json({
        candidates: [{ content: { parts: [{ text: '{"title":"t","content":"c","summaryOfChanges":"s"}' }] } }],
      });
    }
    if (String(url).includes("chat/completions")) {
      return json({
        id: "x",
        model: "test/model",
        choices: [{ message: { role: "assistant", content: '{"title":"t","content":"c","summaryOfChanges":"s"}' }, finish_reason: "stop" }],
      });
    }
    // OpenRouter catalog: the Canvas model must exist and accept structured output.
    if (String(url).includes("/models")) {
      return json({
        data: [
          {
            id: "openrouter/auto",
            name: "Auto",
            supported_parameters: ["tools", "response_format", "structured_outputs"],
            architecture: { input_modalities: ["text"], output_modalities: ["text"] },
          },
        ],
      });
    }
    return json({ data: [] });
  };
}

function systemTextOf(body) {
  return (body.systemInstruction?.parts || []).map((p) => p.text).join("\n");
}

async function loadWith(storage) {
  globalThis.window = { localStorage: createLocalStorage(storage) };
  const gemini = await import("./gemini.js");
  return gemini;
}

test("Gemini: canvas (quick action) receives the user instruction in systemInstruction", async () => {
  const calls = [];
  installFakeFetch(calls);
  const { callGeminiStructuredCanvasAction } = await loadWith({
    [GEMINI_KEY]: "chave-de-teste",
    "espaco-branco:user-instructions": RULE,
  });
  await callGeminiStructuredCanvasAction({ title: "T", content: "C", actionInstruction: "resuma" });
  const call = calls.find((c) => c.url.includes("generativelanguage"));
  assert.ok(call, "requisição ao Gemini feita");
  assert.ok(systemTextOf(call.body).includes(RULE));
  assert.ok(systemTextOf(call.body).includes("editor sênior"), "regra do app preservada");
});

test("Gemini: text turned off does not enter the body", async () => {
  const calls = [];
  installFakeFetch(calls);
  const { callGeminiStructuredCanvasAction } = await loadWith({
    [GEMINI_KEY]: "chave-de-teste",
    "espaco-branco:user-instructions": RULE,
    "espaco-branco:user-instructions-enabled": "false",
  });
  await callGeminiStructuredCanvasAction({ title: "T", content: "C", actionInstruction: "resuma" });
  const call = calls.find((c) => c.url.includes("generativelanguage"));
  assert.equal(systemTextOf(call.body).includes(RULE), false);
});

test("Gemini: with no saved instructions, the body only adds the language directive", async () => {
  const calls = [];
  installFakeFetch(calls);
  const { callGeminiStructuredCanvasAction } = await loadWith({ [GEMINI_KEY]: "chave-de-teste" });
  await callGeminiStructuredCanvasAction({ title: "T", content: "C", actionInstruction: "resuma" });
  const call = calls.find((c) => c.url.includes("generativelanguage"));
  const parts = call.body.systemInstruction.parts;
  assert.equal(parts.length, 2);
  assert.match(parts[parts.length - 1].text, /same language as the user's latest message/);
});

test("OpenRouter: the instruction becomes a system message in Chat Completions", async () => {
  const calls = [];
  installFakeFetch(calls);
  const { callGeminiStructuredCanvasAction } = await loadWith({
    [OR_KEY]: "sk-or-teste",
    "espaco-branco:active-provider": "openrouter",
    "espaco-branco:user-instructions": RULE,
  });
  await callGeminiStructuredCanvasAction({ title: "T", content: "C", actionInstruction: "resuma" });
  const chat = calls.find((c) => c.url.includes("chat/completions"));
  assert.ok(chat, "requisição ao OpenRouter feita");
  const system = chat.body.messages.find((m) => m.role === "system");
  assert.ok(system, "há mensagem de sistema");
  assert.ok(system.content.includes(RULE));
  assert.ok(system.content.includes("editor sênior"));
});

test("OpenRouter: off does not send the instruction", async () => {
  const calls = [];
  installFakeFetch(calls);
  const { callGeminiStructuredCanvasAction } = await loadWith({
    [OR_KEY]: "sk-or-teste",
    "espaco-branco:active-provider": "openrouter",
    "espaco-branco:user-instructions": RULE,
    "espaco-branco:user-instructions-enabled": "false",
  });
  await callGeminiStructuredCanvasAction({ title: "T", content: "C", actionInstruction: "resuma" });
  const chat = calls.find((c) => c.url.includes("chat/completions"));
  const system = chat.body.messages.find((m) => m.role === "system");
  assert.equal(system.content.includes(RULE), false);
});
