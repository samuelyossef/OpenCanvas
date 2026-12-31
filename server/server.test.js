// No real keys and no network: the model and the apps are fakes.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AIMessage, ToolMessage } from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { createApp } from "./app.js";
import { createAppTools, isReadOnlyTool } from "./appTools.js";
import { MAX_MODEL_CALLS } from "./agent.js";
import { createRunner } from "./runner.js";
import { isAllowedRequest } from "./security.js";
import { createTaskApi } from "./taskApi.js";
import { createTaskStore } from "./taskStore.js";

const dir = mkdtempSync(join(tmpdir(), "espaco-server-"));
const opened = [];
after(() => {
  opened.forEach((close) => close());
  rmSync(dir, { recursive: true, force: true });
});

const GEMINI = "AIzaTESTkey_do_not_use_000000000000";
const keys = { gemini: GEMINI, openrouter: "", composio: "ak_test_key_000000" };
const config = { provider: "gemini", model: "fake", userId: "ob_test_user_1" };

/** `plan(messages)` returns the next AIMessage. */
class FakeModel extends BaseChatModel {
  constructor(plan) {
    super({});
    this.plan = plan;
  }
  _llmType() {
    return "fake";
  }
  bindTools() {
    return this;
  }
  async _generate(messages) {
    const message = this.plan(messages);
    return { generations: [{ message, text: message.text }] };
  }
}

const call = (name, args, id) => new AIMessage({ content: "", tool_calls: [{ name, args, id }] });
/** Calls one tool, then answers with what came back. */
const once = (name, args) => (messages) => {
  const last = messages.at(-1);
  return ToolMessage.isInstance(last) ? new AIMessage(`fim: ${last.text}`) : call(name, args, "call-1");
};

function fakeApps(tagsBySlug = {}) {
  const executed = [];
  return {
    executed,
    search: async () => ({ results: [] }),
    tags: async (slug) => tagsBySlug[slug],
    execute: async (slug, args) => {
      executed.push({ slug, args });
      return { data: { ok: true }, error: null };
    },
  };
}

function setup(name, plan, apps = fakeApps()) {
  const store = createTaskStore(join(dir, `${name}.db`));
  const checkpointer = SqliteSaver.fromConnString(join(dir, `${name}-cp.db`));
  const runner = createRunner({ store, checkpointer, makeModel: () => new FakeModel(plan), makeApps: () => apps });
  opened.push(() => {
    store.close();
    checkpointer.db.close();
  });
  return { store, runner, apps };
}

async function runTask({ store, runner }) {
  const { id } = store.create({ prompt: "faça", config });
  runner.start(id, keys);
  await runner.idle();
  return store.get(id);
}

const writeCall = once("app_write", { slug: "GITHUB_CREATE_ISSUE", arguments_json: '{"title":"x"}' });

test("a write pauses, and runs once only after approval", async () => {
  const ctx = setup("approve", writeCall);
  const task = await runTask(ctx);
  assert.equal(task.status, "waiting_approval");
  assert.equal(ctx.apps.executed.length, 0);
  assert.equal(task.pending.actions[0].args.slug, "GITHUB_CREATE_ISSUE");

  assert.equal(ctx.runner.decide(task.id, keys, { pendingId: "old", decisions: ["approve"] }), false);
  const answer = { pendingId: task.pending.id, decisions: ["approve"] };
  assert.equal(ctx.runner.decide(task.id, keys, answer), true);
  assert.equal(ctx.runner.decide(task.id, keys, answer), false);
  await ctx.runner.idle();
  assert.equal(ctx.store.get(task.id).status, "done");
  assert.deepEqual(ctx.apps.executed, [{ slug: "GITHUB_CREATE_ISSUE", args: { title: "x" } }]);
});

test("a refused write does not run", async () => {
  const ctx = setup("reject", writeCall);
  const task = await runTask(ctx);
  ctx.runner.decide(task.id, keys, { pendingId: task.pending.id, decisions: ["reject"] });
  await ctx.runner.idle();
  assert.equal(ctx.store.get(task.id).status, "done");
  assert.equal(ctx.apps.executed.length, 0);
});

test("a paused task resumes in a new runner, as after a restart", async () => {
  const first = setup("restart", writeCall);
  const task = await runTask(first);
  const second = setup("restart", writeCall);
  second.store.interruptUnfinished();
  assert.equal(second.store.get(task.id).status, "waiting_approval");
  second.runner.decide(task.id, keys, { pendingId: task.pending.id, decisions: ["approve"] });
  await second.runner.idle();
  assert.equal(second.store.get(task.id).status, "done");
  assert.equal(second.apps.executed.length, 1);
});

test("background tasks refuse subagents, so no write runs through one", async () => {
  // The model tries to delegate; the task tool is refused and the task goes on without it.
  let calls = 0;
  const ctx = setup("subagent", (messages) => {
    if (ToolMessage.isInstance(messages.at(-1))) {
      assert.match(messages.at(-1).text, /não está disponível/);
      return new AIMessage("fim");
    }
    calls += 1;
    return call("task", { description: "crie a issue", subagent_type: "general-purpose" }, "t1");
  });
  const task = await runTask(ctx);
  assert.equal(calls, 1);
  assert.equal(task.status, "done");
  assert.equal(ctx.apps.executed.length, 0);
});

test("background tasks keep only the app tools and refuse the rest", async () => {
  const seen = [];
  const { backgroundToolsMiddleware } = await import("./agent.js");
  const request = { tools: [{ name: "task" }, { name: "ls" }, { name: "write_file" }, { name: "app_read" }], toolCall: null };
  backgroundToolsMiddleware.wrapModelCall(request, (r) => seen.push(r.tools.map((t) => t.name)));
  assert.deepEqual(seen, [["app_read"]]);
  for (const name of ["task", "write_file"]) {
    const refused = await backgroundToolsMiddleware.wrapToolCall(
      { toolCall: { name, id: "t9", args: {} } },
      () => assert.fail("must not run"),
    );
    assert.equal(refused.status, "error");
    assert.match(refused.content, /não está disponível/);
  }
});

test("app_read runs only tools marked read-only", async () => {
  const slugs = { GITHUB_LIST_ISSUES: ["readOnlyHint"], GITHUB_CREATE_ISSUE: ["createHint"], COMPOSIO_MULTI_EXECUTE_TOOL: ["readOnlyHint"] };
  const apps = fakeApps(slugs);
  const store = createTaskStore(join(dir, "read.db"));
  opened.push(() => store.close());
  const [, read, write] = createAppTools({ apps, store, taskId: "t" });
  await read.invoke({ slug: "GITHUB_LIST_ISSUES" });
  for (const slug of ["GITHUB_CREATE_ISSUE", "GITHUB_GET_UNTAGGED", "COMPOSIO_MULTI_EXECUTE_TOOL"]) {
    assert.match(await read.invoke({ slug }), /^Not done/);
  }
  assert.match(await write.invoke({ slug: "COMPOSIO_REMOTE_BASH" }), /^Not done/);
  assert.deepEqual(apps.executed.map((e) => e.slug), ["GITHUB_LIST_ISSUES"]);
  assert.equal(isReadOnlyTool("GITHUB_DELETE_REPO", ["readOnlyHint"]), false);
});

test("a write interrupted by a crash is not repeated", async () => {
  const apps = fakeApps();
  let crash = true;
  apps.execute = async () => {
    apps.executed.push(1);
    if (crash) throw new Error("socket hang up");
    return { data: 1 };
  };
  const store = createTaskStore(join(dir, "crash.db"));
  opened.push(() => store.close());
  const write = createAppTools({ apps, store, taskId: "t" })[2];
  const toolCall = { type: "tool_call", id: "w1", name: "app_write", args: { slug: "SLACK_SEND_MESSAGE" } };
  assert.match((await write.invoke(toolCall)).text, /NOT repeated/);
  crash = false;
  assert.match((await write.invoke(toolCall)).text, /NOT repeated/);
  assert.equal(apps.executed.length, 1);
});

test("the model call limit ends the task with a clear message", async () => {
  let n = 0;
  const ctx = setup("limit", () => call("app_search", { query: "x" }, `s${(n += 1)}`));
  const task = await runTask(ctx);
  assert.equal(task.status, "failed");
  assert.match(task.error, /Limite de 40/);
  assert.equal(task.calls, MAX_MODEL_CALLS);
});

test("no key reaches the database or the error text", async () => {
  const ctx = setup("keys", () => {
    throw new Error(`bad key ${GEMINI}`);
  });
  const task = await runTask(ctx);
  assert.equal(task.status, "failed");
  assert.ok(!JSON.stringify(task).includes(GEMINI));
});

test("only local, same-origin requests pass", () => {
  const ok = { host: "localhost:4317", origin: "http://localhost:4317", "x-agent-client": "1" };
  assert.equal(isAllowedRequest(ok, { needsClientHeader: true }), true);
  assert.equal(isAllowedRequest({ host: "evil.example" }), false);
  assert.equal(isAllowedRequest({ ...ok, origin: "https://evil.example" }), false);
  assert.equal(isAllowedRequest({ ...ok, "sec-fetch-site": "cross-site" }), false);
  assert.equal(isAllowedRequest({ host: "127.0.0.1:4317" }, { needsClientHeader: true }), false);
});

test("the HTTP API creates, lists and refuses outsiders", async () => {
  const ctx = setup("http", () => new AIMessage("pronto"));
  const server = createApp({ handleTasks: createTaskApi(ctx), distDir: dir });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  opened.push(() => server.close());
  const { port } = server.address();
  const send = (method, path, headers = {}, body) =>
    new Promise((done, fail) => {
      const req = request({ port, host: "127.0.0.1", method, path, headers: { "x-agent-client": "1", ...headers } }, (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => done({ status: res.statusCode, text }));
      });
      req.on("error", fail);
      req.end(body ? JSON.stringify(body) : undefined);
    });

  assert.equal((await send("GET", "/api/agent/health")).status, 200);
  assert.equal((await send("GET", "/api/agent/health", { host: "evil.example" })).status, 403);
  assert.equal((await send("POST", "/api/agent/tasks", {}, { prompt: "oi", model: "fake" })).status, 401);
  const created = await send("POST", "/api/agent/tasks", { "x-gemini-api-key": GEMINI }, { prompt: "oi", model: "fake" });
  assert.equal(created.status, 201);
  await ctx.runner.idle();
  const list = await send("GET", "/api/agent/tasks");
  assert.equal(JSON.parse(list.text).tasks[0].result, "pronto");
  assert.ok(!list.text.includes(GEMINI));
  assert.equal((await send("GET", "/..%2f..%2fpackage.json")).status, 403);
});
