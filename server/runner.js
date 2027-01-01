// Runs one task at a time. Keys stay in memory only, so a restart leaves tasks "interrupted".
import { createHash } from "node:crypto";
import { Command } from "@langchain/langgraph";
import { buildAgent, createModel, UsageMeter } from "./agent.js";
import { createAppTools } from "./appTools.js";
import { createApps } from "./apps.js";
import { sanitizeMessage } from "../api/_lib/composioHandler.js";
import { needsTask } from "../src/lib/requestMode.js";
import { agentSkillFiles } from "../src/config/agents.js";

/** What the person is asked to approve, with an id so an old screen cannot approve a newer request. */
function toPending(interrupts) {
  const actions = interrupts.flatMap((item) => item.value?.actionRequests ?? []).map(({ name, args }) => ({ name, args }));
  const id = createHash("sha256").update(JSON.stringify([interrupts.map((i) => i.id), actions])).digest("hex").slice(0, 16);
  return { id, actions };
}

function redact(text, keys = {}) {
  return Object.values(keys).reduce((out, key) => (key ? out.split(key).join("[removed]") : out), sanitizeMessage(text));
}

export function createRunner({ store, checkpointer, makeModel = createModel, makeApps = createApps }) {
  const secrets = new Map();
  const queue = [];
  let active = null;
  let idle = Promise.resolve();

  async function execute({ id, decisions }) {
    const task = store.get(id);
    const keys = secrets.get(id);
    if (!task || task.status !== "queued" || !keys) return;
    const controller = new AbortController();
    active = { id, controller };
    store.setStatus(id, "running");
    try {
      // Same rule as the chat: thinking only when the task needs it.
      const thinking = needsTask({ prompt: task.prompt });
      const agent = buildAgent({
        model: makeModel({ ...task.config, thinking }, keys),
        fallback: task.config.fallbackModel
          ? makeModel({ ...task.config, model: task.config.fallbackModel, thinking }, keys)
          : null,
        tools: createAppTools({ apps: makeApps({ apiKey: keys.composio, userId: task.config.userId }), store, taskId: id }),
        checkpointer,
        config: task.config,
      });
      const config = {
        configurable: { thread_id: id },
        callbacks: [new UsageMeter(store, id)],
        signal: controller.signal,
        recursionLimit: 1000, // above the model call limit, which is the real stop
      };
      // The skills the person left on are files the agent can read; they stay in the checkpoint after this first call.
      let input = {
        messages: [...(task.config.history ?? []), { role: "user", content: task.prompt }],
        files: agentSkillFiles(task.config.enabledSkills),
      };
      if (decisions) input = new Command({ resume: { decisions } });
      // Continuing after a stop: pick up from the last checkpoint instead of sending the task again.
      else if ((await agent.getState(config)).values?.messages?.length) input = null;

      const result = await agent.invoke(input, config);
      const interrupts = result.__interrupt__ ?? (await agent.getState(config)).tasks.flatMap((step) => step.interrupts);
      if (interrupts.length) {
        store.setStatus(id, "waiting_approval", { from: ["running"], pending: toPending(interrupts) });
      } else {
        store.setStatus(id, "done", { from: ["running"], result: result.messages.at(-1)?.text ?? "" });
        secrets.delete(id);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        store.setStatus(id, "failed", { from: ["running"], error: redact(error?.message || String(error), keys) });
      }
    } finally {
      active = null;
    }
  }

  function enqueue(id, keys, decisions) {
    secrets.set(id, keys);
    queue.push({ id, decisions });
    // execute never rejects on a task error; the catch keeps the chain alive if the store itself fails.
    idle = idle.then(() => execute(queue.shift())).catch((error) => console.error(`[agent] ${error?.name}`));
  }

  return {
    start(id, keys) {
      enqueue(id, keys);
    },

    decide(id, keys, { pendingId, decisions }) {
      const task = store.get(id);
      const pending = task?.pending;
      if (task?.status !== "waiting_approval" || pending?.id !== pendingId) return false;
      if (!Array.isArray(decisions) || decisions.length !== pending.actions.length) return false;
      if (!decisions.every((d) => d === "approve" || d === "reject")) return false;
      if (!store.setStatus(id, "queued", { from: ["waiting_approval"] })) return false;
      pending.actions.forEach((action, i) => {
        if (decisions[i] === "reject") {
          store.addStep(id, { type: "write", slug: action.args?.slug, input: action.args?.arguments_json, status: "rejected" });
        }
      });
      enqueue(
        id,
        keys,
        decisions.map((type) =>
          type === "approve" ? { type } : { type, message: "The person refused this action. Do not try it again." },
        ),
      );
      return true;
    },

    resume(id, keys) {
      if (!store.setStatus(id, "queued", { from: ["interrupted", "failed"] })) return false;
      enqueue(id, keys);
      return true;
    },

    cancel(id) {
      const done = store.setStatus(id, "cancelled", { from: ["queued", "running", "waiting_approval", "interrupted"] });
      if (done && active?.id === id) active.controller.abort();
      if (done) secrets.delete(id);
      return done;
    },

    async remove(id) {
      this.cancel(id);
      if (active?.id === id) await idle;
      secrets.delete(id);
      store.remove(id);
      await checkpointer.deleteThread?.(id);
    },

    /** Resolves when the queue is empty (used by the tests). */
    idle: () => idle,
  };
}
