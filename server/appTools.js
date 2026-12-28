// The agent's three tools for connected apps. Reading and writing are separate tools so that
// app_write can always pause for approval (see agent.js).
import { createHash } from "node:crypto";
import { tool } from "langchain";
import { z } from "zod";
import { classifyTool, limitResult, normalizeArgs } from "../src/services/composioApps.js";

const SLUG_PATTERN = /^[A-Za-z0-9_]{3,100}$/;
const WRITE_TAGS = ["createHint", "updateHint", "destructiveHint"];
const UNKNOWN_WRITE =
  "Result unknown: the connection stopped while this action was running. It was NOT repeated. Tell the person to check the app before trying again.";

function checkSlug(slug) {
  const clean = String(slug ?? "").trim();
  if (!SLUG_PATTERN.test(clean)) throw new Error("slug is invalid");
  // Composio's own meta tools can run other tools, which would skip the approval rule.
  if (clean.toUpperCase().startsWith("COMPOSIO_")) throw new Error("COMPOSIO_ tools are not allowed");
  return clean;
}

function parseArguments(text) {
  if (!String(text ?? "").trim()) return {};
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("arguments_json must be an object");
  return parsed;
}

/** Read only when Composio marks it read-only AND the name reads like one. Anything else needs approval. */
export function isReadOnlyTool(slug, tags) {
  return (
    Array.isArray(tags) &&
    tags.includes("readOnlyHint") &&
    !tags.some((tag) => WRITE_TAGS.includes(tag)) &&
    classifyTool(slug) === "read"
  );
}

const asText = (value) => JSON.stringify(limitResult(value));

/**
 * `apps` is { search(query, toolkit), tags(slug), execute(slug, args) }, or null without a Composio key.
 */
export function createAppTools({ apps, store, taskId }) {
  const step = (entry) => store.addStep(taskId, entry);

  async function guarded(type, slug, input, run) {
    if (!apps) return "No connected apps: the person has not added a Composio key.";
    try {
      const output = await run();
      step({ type, slug, input, output: output.slice(0, 4000) });
      return output;
    } catch (error) {
      const output = `Not done: ${error?.message || "app call failed"}`;
      step({ type, slug, input, output, status: "error" });
      return output;
    }
  }

  const search = tool(
    ({ query, toolkit }) =>
      guarded("search", null, query, async () => asText(await apps.search(query, toolkit || undefined))),
    {
      name: "app_search",
      description:
        "Finds, among the person's connected apps, the tool for a job (e.g. 'list issues', 'create event'). Returns slugs and argument names. Use before app_read or app_write.",
      schema: z.object({ query: z.string(), toolkit: z.string().optional() }),
    },
  );

  const read = tool(
    ({ slug, arguments_json: args }) =>
      guarded("read", slug, args ?? "{}", async () => {
        const clean = checkSlug(slug);
        if (!isReadOnlyTool(clean, await apps.tags(clean))) {
          throw new Error(`${clean} is not marked read-only. Use app_write, which asks the person first.`);
        }
        const out = await apps.execute(clean, parseArguments(args));
        if (out?.error) throw new Error(String(out.error));
        return asText(out?.data ?? null);
      }),
    {
      name: "app_read",
      description: "Runs a read-only tool of a connected app. It does not ask the person.",
      schema: z.object({ slug: z.string(), arguments_json: z.string().optional().describe("Arguments as a JSON object in text.") }),
    },
  );

  const write = tool(
    ({ slug, arguments_json: args }, config) =>
      guarded("write", slug, args ?? "{}", async () => {
        const clean = checkSlug(slug);
        const input = normalizeArgs(clean, parseArguments(args));
        const callKey = createHash("sha256")
          .update(`${config?.toolCall?.id}\n${clean}\n${JSON.stringify(input)}`)
          .digest("hex");
        const previous = store.getWrite(taskId, callKey);
        if (previous) return previous.status === "done" ? previous.output : UNKNOWN_WRITE;
        store.startWrite(taskId, callKey);
        let out;
        try {
          out = await apps.execute(clean, input);
        } catch {
          return UNKNOWN_WRITE;
        }
        const failed = out?.error || out?.successful === false;
        const output = failed ? `Not done: ${out?.error || "Composio reported no success."}` : asText(out?.data ?? null);
        store.finishWrite(taskId, callKey, output);
        return output;
      }),
    {
      name: "app_write",
      description:
        "Runs a tool that creates, sends, changes or deletes something in a connected app. The person approves it first. Never say it was done before you see the result.",
      schema: z.object({ slug: z.string(), arguments_json: z.string().optional().describe("Arguments as a JSON object in text.") }),
    },
  );

  return [search, read, write];
}
