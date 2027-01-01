// Background tasks: thinking is off unless the task needs it, the same rule as the chat.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AIMessage } from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { ChatOpenRouter } from "@langchain/openrouter";
import { createModel, thinkingOptions } from "./agent.js";
import { createRunner } from "./runner.js";
import { createTaskStore } from "./taskStore.js";

const dir = mkdtempSync(join(tmpdir(), "espaco-agent-"));
const opened = [];
after(() => {
  opened.forEach((close) => close());
  rmSync(dir, { recursive: true, force: true });
});

const keys = { gemini: "AIzaTESTkey_do_not_use_000000000000", openrouter: "sk-or-test-000000", composio: "" };

test("thinking options: off by default, on only when the task needs it", () => {
  assert.deepEqual(thinkingOptions({ provider: "openrouter" }), {});
  assert.deepEqual(thinkingOptions({ provider: "openrouter", thinking: true }), {
    modelKwargs: { reasoning: { effort: "low" } },
  });
  assert.deepEqual(thinkingOptions({ provider: "gemini" }), { thinkingLevel: "MINIMAL" });
  assert.deepEqual(thinkingOptions({ provider: "gemini", thinking: true }), { thinkingLevel: "LOW" });
});

test("the OpenRouter model sends no reasoning field when thinking is off", () => {
  const off = createModel({ provider: "openrouter", model: "fake/model" }, keys);
  assert.ok(off instanceof ChatOpenRouter);
  assert.equal(off.modelKwargs, undefined);

  const on = createModel({ provider: "openrouter", model: "fake/model", thinking: true }, keys);
  assert.deepEqual(on.modelKwargs, { reasoning: { effort: "low" } });
});

test("the runner turns thinking on only for a task, and passes it to the model", async () => {
  const seen = [];
  const store = createTaskStore(join(dir, "thinking.db"));
  const checkpointer = SqliteSaver.fromConnString(join(dir, "thinking-cp.db"));
  opened.push(() => {
    store.close();
    checkpointer.db.close();
  });
  class Answer extends BaseChatModel {
    _llmType() {
      return "fake";
    }
    bindTools() {
      return this;
    }
    async _generate() {
      return { generations: [{ message: new AIMessage("ok"), text: "ok" }] };
    }
  }
  const runner = createRunner({
    store,
    checkpointer,
    makeModel: (config) => {
      seen.push(config.thinking);
      return new Answer({});
    },
    makeApps: () => ({ search: async () => ({ results: [] }) }),
  });
  const config = { provider: "gemini", model: "fake", userId: "ob_test_user_1" };

  for (const prompt of ["oi, tudo bem?", "analise o contrato em anexo e compare as cláusulas"]) {
    const { id } = store.create({ prompt, config });
    runner.start(id, keys);
    await runner.idle();
    assert.equal(store.get(id).status, "done");
  }
  assert.deepEqual(seen, [false, true]);
});

test("background tasks see the skills that are on, and may only read them", async () => {
  const seen = { tools: [], system: "", files: [] };
  const store = createTaskStore(join(dir, "skills.db"));
  const checkpointer = SqliteSaver.fromConnString(join(dir, "skills-cp.db"));
  opened.push(() => {
    store.close();
    checkpointer.db.close();
  });
  class Probe extends BaseChatModel {
    _llmType() {
      return "fake";
    }
    bindTools(tools) {
      seen.tools = tools.map((tool) => tool.name);
      return this;
    }
    async _generate(messages) {
      seen.system = messages.find((m) => m._getType() === "system")?.text ?? "";
      return { generations: [{ message: new AIMessage("ok"), text: "ok" }] };
    }
  }
  const runner = createRunner({
    store,
    checkpointer,
    makeModel: () => new Probe({}),
    makeApps: () => ({ search: async () => ({ results: [] }) }),
  });
  const config = { provider: "gemini", model: "fake", userId: "ob_test_user_1", enabledSkills: { translation: false } };
  const { id } = store.create({ prompt: "oi", config });
  runner.start(id, keys);
  await runner.idle();

  assert.equal(store.get(id).status, "done");
  assert.ok(seen.tools.includes("read_file"), "the model can open a SKILL.md");
  assert.ok(seen.tools.includes("app_write"));
  assert.ok(!seen.tools.includes("write_file"), "the model cannot write files");
  assert.ok(!seen.tools.includes("task"), "no subagents");
  assert.match(seen.system, /spreadsheet-builder/);
  assert.doesNotMatch(seen.system, /translation/, "a skill that is off is not listed");
});
