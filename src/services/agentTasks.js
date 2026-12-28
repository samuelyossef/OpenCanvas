// Client of the local agent server (server/). The keys go in headers, only to this same origin.
import { getComposioApiKey, getComposioUserId, getGeminiApiKey, getOpenRouterApiKey } from "../config/apiKey.js";
import { CHAT_MODELS } from "../config/constants.js";
import { getDefaultChatModel, isOpenRouterActive } from "../config/modelPrefs.js";
import { getFunctionPrefs } from "../config/openrouterPrefs.js";
import { buildUserInstructionsPart } from "../config/userInstructions.js";
import { languageDirective } from "../i18n/index.js";

export const ACTIVE_STATUSES = ["queued", "running"];

/** The provider and model of the Chat preference, plus what the agent needs to follow the person's rules. */
export function buildTaskBody(prompt, agentsMd = "") {
  let choice;
  if (isOpenRouterActive(getOpenRouterApiKey())) {
    const { model, fallbacks } = getFunctionPrefs("chat");
    choice = { provider: "openrouter", model, fallbackModel: fallbacks?.[0] };
  } else {
    const preset = CHAT_MODELS.find((m) => m.id === getDefaultChatModel()) || CHAT_MODELS[0];
    choice = { provider: "gemini", model: preset.apiModel, fallbackModel: preset.fallbackApiModel };
  }
  return {
    prompt,
    ...choice,
    userId: getComposioApiKey() ? getComposioUserId() : "",
    agentsMd,
    instructions: [languageDirective(), buildUserInstructionsPart()?.text].filter(Boolean).join("\n\n"),
  };
}

function keyHeaders() {
  const keys = {
    "x-gemini-api-key": getGeminiApiKey(),
    "x-openrouter-api-key": getOpenRouterApiKey(),
    "x-composio-api-key": getComposioApiKey(),
  };
  return Object.fromEntries(Object.entries(keys).filter(([, value]) => value));
}

/** Throws an Error with `code` from the server, or "offline" when there is no local server here. */
async function request(method, path, { body, withKeys = false, fetchImpl = fetch } = {}) {
  let response;
  let data;
  try {
    response = await fetchImpl(`/api/agent${path}`, {
      method,
      headers: { "Content-Type": "application/json", "x-agent-client": "1", ...(withKeys ? keyHeaders() : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    data = await response.json();
  } catch {
    throw Object.assign(new Error("offline"), { code: "offline" });
  }
  if (!response.ok) {
    const code = typeof data?.error === "string" ? data.error : "offline";
    throw Object.assign(new Error(code), { code });
  }
  return data;
}

export const listTasks = async (options) => (await request("GET", "/tasks", options)).tasks;
export const getTask = (id, options) => request("GET", `/tasks/${id}`, options);
export const createTask = (prompt, agentsMd, options) =>
  request("POST", "/tasks", { ...options, body: buildTaskBody(prompt, agentsMd), withKeys: true });
export const decideTask = (id, pendingId, decisions, options) =>
  request("POST", `/tasks/${id}/decide`, { ...options, body: { pendingId, decisions }, withKeys: true });
export const continueTask = (id, options) => request("POST", `/tasks/${id}/continue`, { ...options, withKeys: true });
export const cancelTask = (id, options) => request("POST", `/tasks/${id}/cancel`, options);
export const deleteTask = (id, options) => request("DELETE", `/tasks/${id}`, options);

/** Arguments arrive as JSON text; shows them indented, or as they are when not JSON. */
export function prettyArguments(text) {
  try {
    return JSON.stringify(JSON.parse(text || "{}"), null, 2);
  } catch {
    return String(text);
  }
}

/** Server steps in the shape ToolCallsSection draws. */
export function toToolCalls(steps, searchLabel) {
  return steps.map((step) => ({
    tool_call_id: String(step.id),
    tool_name: step.slug || step.type,
    tool_category: step.type === "search" ? "search" : "tool",
    message: step.slug || searchLabel,
    status: step.status === "done" ? "done" : "error",
    inputs: step.input ? { arguments: step.input } : {},
    output: step.output || "",
  }));
}
