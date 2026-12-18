// Deep Research orchestrator: a planner, parallel search workers and one synthesis call.
// It has no network code of its own. The caller passes the model functions in `deps`, so the
// flow can be tested without an API key and reused by the chat and by the Canvas.
import {
  clampSubquestions,
  createPlan,
  extraWorkerAllowance,
  parsePlan,
  parsePlannerOutput,
  pendingSubquestions,
  RESEARCH_LIMITS,
  setSubquestionResult,
  spendGenerative,
} from "../lib/deepResearchPlan.js";
import { buildSourceList, citedSources, validateCitations } from "../lib/citations.js";

/** Longest text kept from one finding when it goes to synthesis (about 1,000 tokens). */
export const MAX_FINDING_CHARS = 4000;
/** Parallel workers at most. */
const CONCURRENCY = 5;

function abortError() {
  const err = new Error("Pesquisa cancelada");
  err.name = "AbortError";
  return err;
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError();
}

/** Runs `items` through `worker`, at most `limit` at a time. Results keep the input order. */
async function mapWithLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(lanes);
  return results;
}

/**
 * Runs the flow.
 *
 * deps (all async):
 *   decide({ question })                  -> "simple" | "compare" | "broad"; errors fall back to "simple"
 *   answerSimple({ question, signal })    -> { text, sources? }
 *   planner({ question, mode, signal })   -> text containing { "subquestions": [...] }
 *   worker({ subquestion, signal })       -> { findings: [{ key, label, url?, fileName?, page?, confidence?, text }] }
 *   checkCoverage({ question, subquestions, signal }) -> ids of subquestions that still lack an answer
 *   synthesize({ question, findings, signal }) -> text with [n] citations; n is the number in `findings`
 *
 * options:
 *   mode     skips the router when given
 *   resume   a saved plan (JSON string or object): only pending subquestions run again
 *   approve  async ({ plan }) -> boolean; asked before a "broad" run starts
 *   onEvent  receives progress events: mode, plan, workers, subquestion, synthesis
 *   signal   AbortSignal; cancelling throws an AbortError
 *
 * Returns { mode, text, sources, invalid, plan } or { mode, cancelled: true, plan }.
 */
export async function runDeepResearch({ question, deps, mode, resume, approve, onEvent = () => {}, signal }) {
  const emit = (event) => onEvent(event);

  let plan = resume ? parsePlan(resume) : null;

  if (!plan) {
    let chosen = mode;
    if (!chosen) {
      try {
        chosen = await deps.decide({ question });
      } catch {
        chosen = "simple";
      }
      throwIfAborted(signal);
    }

    if (chosen === "simple") {
      emit({ type: "mode", mode: "simple" });
      const answer = await deps.answerSimple({ question, signal });
      throwIfAborted(signal);
      return { mode: "simple", text: answer.text, sources: answer.sources ?? [], invalid: [], plan: null };
    }

    emit({ type: "mode", mode: chosen });
    const planText = await deps.planner({ question, mode: chosen, signal });
    throwIfAborted(signal);
    const subquestions = clampSubquestions(parsePlannerOutput(planText) ?? [question], chosen);
    plan = spendGenerative(createPlan({ question, mode: chosen, subquestions }));
  } else {
    emit({ type: "resume", mode: plan.mode });
  }
  emit({ type: "plan", plan });

  if (plan.mode === "broad" && approve) {
    const approved = await approve({ plan });
    throwIfAborted(signal);
    if (!approved) return { mode: plan.mode, cancelled: true, plan };
  }

  // Base workers. Synthesis needs one call, so workers may use at most the base cap minus planner and synthesis.
  const baseRoom = RESEARCH_LIMITS[plan.mode].generative - plan.usage.generative - 1;
  const runWorkers = async (items) => {
    emit({ type: "workers", count: items.length });
    await mapWithLimit(items, CONCURRENCY, async (item) => {
      throwIfAborted(signal);
      let result;
      try {
        result = await deps.worker({ subquestion: item.text, signal });
      } catch (err) {
        if (err?.name === "AbortError" || signal?.aborted) throw err;
        // One failed search must not sink the report: mark it and let the others finish.
        plan = spendGenerative(plan);
        plan = setSubquestionResult(plan, item.id, { status: "failed", findings: [] });
        emit({ type: "subquestion", id: item.id, status: "failed", plan });
        return;
      }
      throwIfAborted(signal);
      plan = spendGenerative(plan);
      plan = setSubquestionResult(plan, item.id, { status: "done", findings: result.findings ?? [] });
      emit({ type: "subquestion", id: item.id, status: "done", plan });
    });
  };

  const pending = pendingSubquestions(plan).slice(0, Math.max(0, baseRoom));
  if (pending.length > 0) await runWorkers(pending);

  // Gap check: a Decisions call (not counted as text). Re-runs only the missing subquestions, once.
  const allowance = extraWorkerAllowance(plan);
  if (allowance > 0 && plan.subquestions.some((q) => q.status !== "done")) {
    const missing = new Set(
      (await deps.checkCoverage({ question, subquestions: plan.subquestions, signal })) ?? []
    );
    throwIfAborted(signal);
    const rerun = plan.subquestions.filter((q) => missing.has(q.id) || q.status === "failed").slice(0, allowance);
    if (rerun.length > 0) {
      plan = { ...plan, usage: { ...plan.usage, extraRoundUsed: true } };
      for (const item of rerun) plan = setSubquestionResult(plan, item.id, { status: "pending", findings: [] });
      await runWorkers(rerun.map((item) => plan.subquestions.find((q) => q.id === item.id)));
    }
  }

  const findings = plan.subquestions.flatMap((q) => (q.status === "done" ? q.findings ?? [] : []));
  const { sources, numberOf } = buildSourceList(findings);
  // One entry per source: a source found by several workers is sent to synthesis once.
  const seenKeys = new Set();
  const numbered = findings
    .filter((f) => {
      const key = String(f.key ?? "").trim();
      if (!numberOf.has(key) || seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    })
    .map((f) => ({
      n: numberOf.get(String(f.key).trim()),
      label: f.label ?? f.key,
      text: String(f.text ?? "").slice(0, MAX_FINDING_CHARS),
    }));

  emit({ type: "synthesis" });
  plan = spendGenerative(plan);
  const draft = await deps.synthesize({ question, findings: numbered, signal });
  throwIfAborted(signal);

  const checked = validateCitations(draft, new Set(sources.map((s) => s.n)));
  return {
    mode: plan.mode,
    text: checked.text,
    sources: citedSources(sources, checked.used),
    invalid: checked.invalid,
    plan,
  };
}
