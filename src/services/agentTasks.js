// Client of the local agent server (server/). The keys go in headers, only to this same origin.
import { getComposioApiKey, getComposioUserId, getGeminiApiKey, getOpenRouterApiKey } from "../config/apiKey.js";
import { CHAT_MODELS } from "../config/constants.js";
import { getDefaultChatModel, isOpenRouterActive } from "../config/modelPrefs.js";
import { getAppsChatEnabled } from "../config/composioPrefs.js";
import { getFunctionPrefs } from "../config/openrouterPrefs.js";
import { buildUserInstructionsPart } from "../config/userInstructions.js";
import { languageDirective } from "../i18n/index.js";
import { isAppRequest } from "../lib/requestMode.js";

export const ACTIVE_STATUSES = ["queued", "running"];
/** Statuses that can still change without the person doing anything here. */
export const LIVE_STATUSES = [...ACTIVE_STATUSES, "waiting_approval"];

/**
 * The chat hands a message to the agent when it asks for something in a connected app and nothing
 * else in it (files, search, research, image, Canvas) needs the ordinary chat.
 */
export function shouldUseAgent({ prompt, files = [], options = {} }) {
  if (files.length || options.search || options.research || options.imageMode || options.systemInstruction) return false;
  return Boolean(getComposioApiKey()) && getAppsChatEnabled() && isAppRequest(prompt);
}

/** The recent messages, so the agent knows what "it" or "that one" refers to. */
export const toHistory = (messages = []) =>
  messages
    .filter((m) => (m.role === "user" || m.role === "assistant") && m.text)
    .slice(-10)
    .map((m) => ({ role: m.role, text: String(m.text).slice(0, 4000) }));

/** The provider and model of the Chat preference, plus what the agent needs to follow the person's rules. */
export function buildTaskBody(
  prompt,
  { agentsMd = "", history = [], modelChoice = getDefaultChatModel(), enabledSkills = {} } = {}
) {
  let choice;
  if (isOpenRouterActive(getOpenRouterApiKey())) {
    const { model, fallbacks } = getFunctionPrefs("chat");
    choice = { provider: "openrouter", model, fallbackModel: fallbacks?.[0] };
  } else {
    const preset = CHAT_MODELS.find((m) => m.id === modelChoice) || CHAT_MODELS[0];
    choice = { provider: "gemini", model: preset.apiModel, fallbackModel: preset.fallbackApiModel };
  }
  return {
    prompt,
    history: toHistory(history),
    ...choice,
    userId: getComposioApiKey() ? getComposioUserId() : "",
    agentsMd,
    enabledSkills,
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

/** True when the local server answers here. It never does on the published site. */
export async function serverAvailable(options) {
  try {
    return (await request("GET", "/health", options)).ok === true;
  } catch {
    return false;
  }
}

export const getTask = (id, options) => request("GET", `/tasks/${id}`, options);
export const createTask = async (prompt, context, options) =>
  (await request("POST", "/tasks", { ...options, body: buildTaskBody(prompt, context), withKeys: true })).task;
export const decideTask = (id, pendingId, decisions, options) =>
  request("POST", `/tasks/${id}/decide`, { ...options, body: { pendingId, decisions }, withKeys: true });
export const continueTask = (id, options) => request("POST", `/tasks/${id}/continue`, { ...options, withKeys: true });
export const cancelTask = (id, options) => request("POST", `/tasks/${id}/cancel`, options);

/** Arguments arrive as JSON text; shows them indented, or as they are when not JSON. */
export function prettyArguments(text) {
  try {
    return JSON.stringify(JSON.parse(text || "{}"), null, 2);
  } catch {
    return String(text);
  }
}

/** What the chat message keeps about its task. */
export function taskState({ task, steps = [] }) {
  return { id: task.id, status: task.status, pending: task.pending, error: task.error, steps };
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
