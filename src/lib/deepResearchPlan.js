// Plan state for the Deep Research flow: a JSON object that the app can save, resume and show.
// Pure: no browser APIs. Every call that produces text counts, including the search workers.
// Decisions calls (routing, coverage) are cheap and are not counted here.

/**
 * `generative` is the base cap: planner + workers + one synthesis.
 * `workers` is the most subquestions a plan can hold in that base.
 */
export const RESEARCH_LIMITS = {
  simple: { workers: 0, generative: 1 },
  compare: { workers: 3, generative: 5 },
  broad: { workers: 5, generative: 7 },
};

/** One gap-check round may add this many workers, once, on top of the base cap. */
export const EXTRA_WORKERS = 2;

export const MODES = Object.keys(RESEARCH_LIMITS);

const MAX_SUBQUESTION_CHARS = 300;

/** Highest number of text-producing calls a run can make, extra round included. */
export function hardCap(mode) {
  return RESEARCH_LIMITS[mode].generative + EXTRA_WORKERS;
}

/** Trims, drops empty and duplicate items, and caps the count at the mode's worker limit. */
export function clampSubquestions(list, mode) {
  const limit = RESEARCH_LIMITS[mode]?.workers ?? 0;
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (out.length >= limit) break;
    const text = String(item ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_SUBQUESTION_CHARS);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

/** Creates a plan. Each subquestion becomes { id, text, status, findings }. */
export function createPlan({ question, mode, subquestions = [] }) {
  if (!MODES.includes(mode)) throw new Error(`Modo de pesquisa desconhecido: ${mode}`);
  const cleaned = clampSubquestions(subquestions, mode);
  return {
    version: 1,
    question: String(question ?? "").trim(),
    mode,
    usage: { generative: 0, extraRoundUsed: false },
    subquestions: cleaned.map((text, index) => ({
      id: `q${index + 1}`,
      text,
      status: "pending",
      findings: [],
    })),
  };
}

/** Subquestions still to run, in plan order. */
export function pendingSubquestions(plan) {
  return plan.subquestions.filter((q) => q.status === "pending");
}

/** Marks one subquestion as done (with findings) or failed. Returns a new plan. */
export function setSubquestionResult(plan, id, { status, findings = [] }) {
  if (status !== "done" && status !== "failed" && status !== "pending") throw new Error(`Status inválido: ${status}`);
  return {
    ...plan,
    subquestions: plan.subquestions.map((q) => (q.id === id ? { ...q, status, findings } : q)),
  };
}

/**
 * A saved plan, ready to run again: failed subquestions go back to pending, and the run gets its own call budget
 * (only the planner call is already spent), because the person asked for it.
 */
export function reopenPlan(plan) {
  return {
    ...plan,
    usage: { generative: 1, extraRoundUsed: false },
    subquestions: plan.subquestions.map((q) => (q.status === "failed" ? { ...q, status: "pending" } : q)),
  };
}

/** Counts one text-producing call. Throws when it would pass the hard cap, so no run overspends. */
export function spendGenerative(plan) {
  const used = plan.usage.generative + 1;
  if (used > hardCap(plan.mode)) throw new Error(`Limite de chamadas da pesquisa atingido (${hardCap(plan.mode)})`);
  return { ...plan, usage: { ...plan.usage, generative: used } };
}

/**
 * Worker calls the gap-check round may add. Zero once used. Keeps one call free for the final synthesis.
 */
export function extraWorkerAllowance(plan) {
  if (plan.usage.extraRoundUsed) return 0;
  const left = hardCap(plan.mode) - plan.usage.generative - 1;
  return Math.max(0, Math.min(EXTRA_WORKERS, left));
}

/** Serialises the plan to JSON for localStorage. */
export function serializePlan(plan) {
  return JSON.stringify(plan);
}

/**
 * Parses a saved plan (JSON string or object). Returns null when the shape is wrong,
 * so a corrupt entry starts a new run instead of breaking the app.
 */
export function parsePlan(json) {
  let plan;
  try {
    plan = typeof json === "string" ? JSON.parse(json) : json;
  } catch {
    return null;
  }
  if (!plan || plan.version !== 1 || !MODES.includes(plan.mode)) return null;
  if (!Array.isArray(plan.subquestions) || typeof plan.question !== "string") return null;
  if (!plan.usage || !Number.isInteger(plan.usage.generative)) return null;
  const valid = plan.subquestions.every(
    (q) => typeof q?.id === "string" && typeof q?.text === "string" && ["pending", "done", "failed"].includes(q?.status)
  );
  return valid ? plan : null;
}

/**
 * Reads the planner's answer. It must contain a JSON object like { "subquestions": ["..."] }.
 * Returns the list, or null when nothing usable was found.
 */
export function parsePlannerOutput(text) {
  const match = String(text ?? "").match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    return Array.isArray(parsed.subquestions) ? parsed.subquestions : null;
  } catch {
    return null;
  }
}
