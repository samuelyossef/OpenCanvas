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

const { setNvidiaApiKey } = await import("../config/apiKey.js");
const { nvidiaGenerate, fetchNvidiaModels, toNvidiaBody } = await import("./nvidia.js");

const sse = (...chunks) => chunks.map((c) => `data: ${typeof c === "string" ? c : JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";

const realFetch = globalThis.fetch;
let calls;
const respond = (status, json) => {
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(typeof json === "string" ? json : JSON.stringify(json), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
};

beforeEach(() => {
  store.clear();
  calls = [];
  setNvidiaApiKey("nvapi-test");
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const geminiPayload = {
  systemInstruction: { parts: [{ text: "Seja breve." }] },
  contents: [{ role: "user", parts: [{ text: "Oi" }] }],
  generationConfig: {},
};

test("toNvidiaBody maps system and user text and function tools", () => {
  const body = toNvidiaBody(
    {
      ...geminiPayload,
      tools: [{ functionDeclarations: [{ name: "soma", description: "Soma", parameters: { type: "OBJECT", properties: { a: { type: "NUMBER" } } } }] }],
    },
    "nvidia/m",
  );
  assert.equal(body.model, "nvidia/m");
  assert.deepEqual(body.messages[0], { role: "system", content: "Seja breve." });
  assert.deepEqual(body.messages[1], { role: "user", content: [{ type: "text", text: "Oi" }] });
  assert.equal(body.tools[0].function.name, "soma");
  assert.equal(body.tools[0].function.parameters.type, "object");
  assert.equal(body.response_format, undefined);
});

test("toNvidiaBody asks for JSON when the payload has a response schema", () => {
  const body = toNvidiaBody({ ...geminiPayload, generationConfig: { responseSchema: { type: "OBJECT" } } }, "m");
  assert.deepEqual(body.response_format, { type: "json_object" });
});

test("nvidiaGenerate sends the key in a header to the proxy and returns Gemini format", async () => {
  respond(200, sse({ model: "nvidia/m", choices: [{ delta: { content: "Olá" } }] }, { choices: [{ delta: { content: "!" } }] }));
  const response = await nvidiaGenerate(geminiPayload, "nvidia/m");
  assert.equal(calls[0].url, "/api/nvidia?path=chat/completions");
  assert.equal(JSON.parse(calls[0].init.body).stream, true);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["x-nvidia-api-key"], "nvapi-test");
  assert.equal(calls[0].url.includes("nvapi-test"), false);
  assert.equal(calls[0].init.body.includes("nvapi-test"), false);
  const json = await response.json();
  assert.equal(json.candidates[0].content.parts[0].text, "Olá!");
  assert.equal(json.model, "nvidia/m");
});

test("nvidiaGenerate throws the NVIDIA message and status on refusal", async () => {
  respond(401, { error: { message: "Invalid API key" } });
  await assert.rejects(nvidiaGenerate(geminiPayload, "nvidia/m"), (err) => {
    assert.equal(err.status, 401);
    assert.match(err.message, /NVIDIA \(401\): Invalid API key/);
    return true;
  });
});

test("nvidiaGenerate treats an error returned with HTTP 200 as a failure", async () => {
  respond(200, sse({ error: { message: "model busy" } }));
  await assert.rejects(nvidiaGenerate(geminiPayload, "nvidia/m"), /model busy/);
});

test("fetchNvidiaModels lists every model, sorted by id", async () => {
  respond(200, {
    object: "list",
    data: [
      { id: "nvidia/zeta", owned_by: "nvidia" },
      { id: "meta/llama", owned_by: "meta" },
      { id: "" },
    ],
  });
  const models = await fetchNvidiaModels("nvapi-test");
  assert.deepEqual(models.map((m) => m.id), ["meta/llama", "nvidia/zeta"]);
  assert.equal(models[0].owner, "meta");
  assert.equal(calls[0].url, "/api/nvidia?path=models");
  assert.equal(calls[0].init.headers["x-nvidia-api-key"], "nvapi-test");
});

test("fetchNvidiaModels reports a rejected key", async () => {
  respond(401, { error: { message: "bad key" } });
  await assert.rejects(fetchNvidiaModels("nvapi-test"), /NVIDIA \(401\): bad key/);
});

test("assembles reasoning, content and a streamed tool call into one reply", async () => {
  respond(
    200,
    sse(
      { model: "nvidia/m", choices: [{ delta: { reasoning_content: "pensando" } }] },
      { choices: [{ delta: { content: "Vou " } }] },
      { choices: [{ delta: { content: "somar." } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "soma", arguments: "{\"a\":" } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "1}" } }] }, finish_reason: "tool_calls" }] },
    ),
  );
  const json = await (await nvidiaGenerate(geminiPayload, "nvidia/m")).json();
  const parts = json.candidates[0].content.parts;
  assert.equal(parts[0].thought, true);
  assert.equal(parts[0].text, "pensando");
  assert.equal(parts[1].text, "Vou somar.");
  assert.deepEqual(parts[2].functionCall, { name: "soma", args: { a: 1 } });
});

test("a reply cut before its closing line is reported, not shown as complete", async () => {
  respond(200, "data: {\"choices\":[{\"delta\":{\"content\":\"parcial\"}}]}\n\n");
  await assert.rejects(nvidiaGenerate(geminiPayload, "nvidia/m"), (err) => {
    assert.equal(err.status, 502);
    assert.match(err.message, /interrompida/);
    return true;
  });
});

test("a stream that goes silent is cut after the idle limit", async () => {
  globalThis.fetch = async () => {
    const silent = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode("data: {\"choices\":[{\"delta\":{\"content\":\"a\"}}]}\n\n"));
      },
    });
    return new Response(silent, { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  await assert.rejects(nvidiaGenerate(geminiPayload, "nvidia/m", undefined, { idleMs: 30 }), (err) => {
    assert.equal(err.status, 504);
    assert.match(err.message, /sem responder/);
    return true;
  });
});

test("a user cancel is not reported as a timeout", async () => {
  const controller = new AbortController();
  globalThis.fetch = (url, init) =>
    new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => {
        const e = new Error("aborted");
        e.name = "AbortError";
        reject(e);
      });
      setTimeout(() => controller.abort(), 5);
    });
  await assert.rejects(nvidiaGenerate(geminiPayload, "nvidia/m", controller.signal, { idleMs: 5000 }), { name: "AbortError" });
});

test("thinking mode is sent only when asked for", () => {
  const on = toNvidiaBody(geminiPayload, "m", { thinkingMode: "disabled" });
  assert.deepEqual(on.chat_template_kwargs, { thinking_mode: "disabled" });
  assert.equal(toNvidiaBody(geminiPayload, "m").chat_template_kwargs, undefined);
});

test("an already cancelled signal sends nothing to the proxy", async () => {
  const controller = new AbortController();
  controller.abort();
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response("{}", { status: 200 });
  };
  await assert.rejects(nvidiaGenerate(geminiPayload, "nvidia/m", controller.signal), { name: "AbortError" });
  assert.equal(called, false);
});
