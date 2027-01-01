// Routes under /api/agent. Returns { status, body }; index.js does the HTTP part.

const MAX_PROMPT = 8000;
const MAX_EXTRA = 20000;
const MODEL_PATTERN = /^[A-Za-z0-9_.:/~-]{1,120}$/;
const USER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

const json = (status, body) => ({ status, body });

function readKeys(headers) {
  const value = (name) => String(headers[name] || "").trim().slice(0, 4096);
  return {
    gemini: value("x-gemini-api-key"),
    openrouter: value("x-openrouter-api-key"),
    composio: value("x-composio-api-key"),
  };
}

/** The list view does not need the prompts and instructions saved in the config. */
function publicTask({ config, ...task }) {
  return { ...task, model: config.model, provider: config.provider };
}

function readHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.text === "string" && m.text)
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.text.slice(0, 4000) }));
}

/** Only the on/off flag of each skill id comes from the person; the skill text is read from the catalog. */
function readEnabledSkills(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([id, on]) => id.length <= 64 && typeof on === "boolean")
      .slice(0, 100),
  );
}

function readConfig(body) {
  const provider = body.provider === "openrouter" ? "openrouter" : "gemini";
  const model = String(body.model || "");
  if (!MODEL_PATTERN.test(model)) return null;
  const userId = String(body.userId || "");
  return {
    provider,
    model,
    history: readHistory(body.history),
    fallbackModel: MODEL_PATTERN.test(String(body.fallbackModel || "")) ? String(body.fallbackModel) : "",
    userId: USER_ID_PATTERN.test(userId) ? userId : "",
    agentsMd: String(body.agentsMd || "").slice(0, MAX_EXTRA),
    instructions: String(body.instructions || "").slice(0, MAX_EXTRA),
    enabledSkills: readEnabledSkills(body.enabledSkills),
  };
}

export function createTaskApi({ store, runner }) {
  return async function handle({ method, path, headers, body }) {
    const parts = path.replace(/^\/api\/agent\/?/, "").split("/").filter(Boolean);
    const [resource, id, action] = parts;

    if (resource === "health" && method === "GET") return json(200, { ok: true });
    if (resource !== "tasks" || parts.length > 3) return json(404, { error: "not_found" });

    const keys = readKeys(headers);
    const hasModelKey = (provider) => Boolean(provider === "openrouter" ? keys.openrouter : keys.gemini);

    if (!id) {
      if (method === "GET") return json(200, { tasks: store.list().map(publicTask) });
      if (method !== "POST") return json(405, { error: "method_not_allowed" });
      const prompt = String(body?.prompt || "").trim();
      const config = readConfig(body || {});
      if (!prompt || prompt.length > MAX_PROMPT || !config) return json(400, { error: "invalid_task" });
      if (!hasModelKey(config.provider)) return json(401, { error: "missing_key" });
      const task = store.create({ prompt, config });
      runner.start(task.id, keys);
      return json(201, { task: publicTask(task) });
    }

    const task = store.get(id);
    if (!task) return json(404, { error: "not_found" });

    if (!action) {
      if (method === "GET") return json(200, { task: publicTask(task), steps: store.steps(id) });
      if (method === "DELETE") {
        await runner.remove(id);
        return json(200, { ok: true });
      }
      return json(405, { error: "method_not_allowed" });
    }

    if (method !== "POST") return json(405, { error: "method_not_allowed" });
    if (action === "cancel") return runner.cancel(id) ? json(200, { ok: true }) : json(409, { error: "wrong_status" });
    if (action !== "decide" && action !== "continue") return json(404, { error: "not_found" });
    if (!hasModelKey(task.config.provider)) return json(401, { error: "missing_key" });
    const ok = action === "decide" ? runner.decide(id, keys, body || {}) : runner.resume(id, keys);
    return ok ? json(200, { ok: true }) : json(409, { error: "wrong_status" });
  };
}
