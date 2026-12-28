import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTaskBody, createTask, getTask, prettyArguments, serverAvailable, shouldUseAgent, toToolCalls } from "./agentTasks.js";

const saved = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => saved.get(k) ?? null,
    setItem: (k, v) => saved.set(k, v),
    removeItem: (k) => saved.delete(k),
  },
};

const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

test("uses the Gemini chat model by default and no Composio id without a key", () => {
  const body = buildTaskBody("faça", { agentsMd: "regras", history: [{ role: "user", text: "antes" }, { role: "assistant", text: "" }] });
  assert.equal(body.provider, "gemini");
  assert.equal(body.model, "gemini-4-hydrogen");
  assert.equal(body.userId, "");
  assert.equal(body.agentsMd, "regras");
  assert.deepEqual(body.history, [{ role: "user", text: "antes" }]);
});

test("sends keys in headers only, never in the body", async () => {
  saved.set("espaco-branco:gemini-api-key", "AIzaTESTkey_do_not_use_000000000000");
  let sent;
  await createTask("oi", {}, {
    fetchImpl: async (url, init) => {
      sent = { url, ...init };
      return reply(201, { task: {} })();
    },
  });
  assert.equal(sent.url, "/api/agent/tasks");
  assert.equal(sent.headers["x-gemini-api-key"], "AIzaTESTkey_do_not_use_000000000000");
  assert.ok(!sent.body.includes("AIzaTEST"));
});

test("reports a missing server as offline and keeps server error codes", async () => {
  await assert.rejects(getTask("1", { fetchImpl: async () => { throw new Error("refused"); } }), { code: "offline" });
  await assert.rejects(getTask("1", { fetchImpl: reply(404, { error: { message: "x" } }) }), { code: "offline" });
  await assert.rejects(getTask("1", { fetchImpl: reply(401, { error: "missing_key" }) }), { code: "missing_key" });
  assert.equal(await serverAvailable({ fetchImpl: reply(404, {}) }), false);
  assert.equal(await serverAvailable({ fetchImpl: reply(200, { ok: true }) }), true);
});

test("hands only plain app requests to the agent", () => {
  saved.set("espaco-branco:composio-api-key", "ak_test");
  saved.set("espaco-branco:composio-gmail-chat", "1");
  assert.equal(shouldUseAgent({ prompt: "liste minhas issues do github" }), true);
  assert.equal(shouldUseAgent({ prompt: "liste minhas issues", options: { search: true } }), false);
  assert.equal(shouldUseAgent({ prompt: "liste minhas issues", files: [{}] }), false);
  assert.equal(shouldUseAgent({ prompt: "olá" }), false);
});

test("formats steps and arguments", () => {
  const [step] = toToolCalls([{ id: 1, type: "write", slug: "A_B", input: "{}", output: null, status: "rejected" }], "Busca");
  assert.equal(step.status, "error");
  assert.equal(step.message, "A_B");
  assert.equal(prettyArguments('{"a":1}'), '{\n  "a": 1\n}');
  assert.equal(prettyArguments("x{"), "x{");
});
