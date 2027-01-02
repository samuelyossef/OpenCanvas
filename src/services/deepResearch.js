// Deep Research orchestrator, as a LangGraph.js graph: a planner, parallel search workers and one synthesis call.
// It uses the "web" entry of LangGraph, which has no Node built-ins, because the app runs in the browser.
// It has no network code of its own. The caller passes the model functions in `deps`, so the
// flow can be tested without an API key and reused by the chat and by the Canvas.
import { Annotation, END, Send, START, StateGraph } from "@langchain/langgraph/web";
import {
  clampSubquestions,
  createPlan,
  extraWorkerAllowance,
  parsePlan,
  parsePlannerOutput,
  pendingSubquestions,
  reopenPlan,
  RESEARCH_LIMITS,
  setSubquestionResult,
  spendGenerative,
  hardCap,
} from "../lib/deepResearchPlan.js";
import { buildSourceList, citedSources, NO_SOURCE_PREFIX, validateCitations } from "../lib/citations.js";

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

/** Graph state. `plan` is the saveable research plan (see deepResearchPlan.js). */
const ResearchState = Annotation.Root({
  mode: Annotation(),
  plan: Annotation(),
  // Sources and numbered findings collected by the workers. Each update is appended.
  outcomes: Annotation({ reducer: (all, more) => (more === null ? [] : all.concat(more)), default: () => [] }),
  // Subquestions the next dispatch runs.
  queue: Annotation(),
  result: Annotation(),
});

/**
 * Applies worker outcomes to a plan: each one is a text call, whether it failed or not.
 * New findings are added to the ones the subquestion already had, so a failed rerun loses nothing.
 */
function applyOutcomes(plan, outcomes) {
  return outcomes.reduce((next, { id, findings }) => {
    const all = findings.concat(next.subquestions.find((q) => q.id === id)?.findings ?? []);
    return setSubquestionResult(spendGenerative(next), id, { status: all.length > 0 ? "done" : "failed", findings: all });
  }, plan);
}

const hasSources = (plan) => plan.subquestions.some((q) => q.findings?.some((f) => !String(f.key ?? "").startsWith(NO_SOURCE_PREFIX)));

/** Numbers the findings, asks for the report and keeps only citations that point to a real source. */
async function writeReport({ plan, deps, signal }) {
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

  let spent = spendGenerative(plan);
  const draft = await deps.synthesize({ question: plan.question, findings: numbered, signal });
  throwIfAborted(signal);

  const validNumbers = new Set(sources.map((s) => s.n));
  let checked = validateCitations(draft, validNumbers);
  // Reflexion: a text that cites a source that does not exist gets one revision, if the call budget allows it.
  // The revision is kept only when it has fewer invalid citations than the draft.
  if (checked.invalid.length > 0 && deps.revise && spent.usage.generative < hardCap(spent.mode)) {
    spent = spendGenerative(spent);
    const revised = await deps.revise({ question: plan.question, draft, invalid: checked.invalid, validNumbers: [...validNumbers].sort((a, b) => a - b), signal });
    throwIfAborted(signal);
    const again = validateCitations(revised, validNumbers);
    if (again.invalid.length < checked.invalid.length) checked = again;
  }
  return {
    mode: spent.mode,
    text: checked.text,
    sources: citedSources(sources, checked.used),
    invalid: checked.invalid,
    plan: spent,
  };
}

/**
 * Builds the graph for one run.
 *
 * route -> direct (simple questions)
 * route -> planning -> approval -> dispatch -> searchWorker (one per subquestion, in parallel)
 *       -> collect -> gapCheck -> dispatch (one extra round) or synthesis (no report when no source was found)
 */
function buildResearchGraph({ question, deps, mode, resume, approve, emit, signal }) {
  // Plan as seen by progress events: updated as each worker ends, before the graph joins them.
  let progress = null;
  // Message of the last failed search, to explain a run that found nothing.
  let lastFailure = "";

  const route = async () => {
    const parsed = resume ? parsePlan(resume) : null;
    if (parsed) {
      const saved = reopenPlan(parsed);
      emit({ type: "resume", mode: saved.mode });
      return { mode: saved.mode, plan: saved };
    }
    let chosen = mode;
    if (!chosen) {
      try {
        chosen = await deps.decide({ question });
      } catch {
        chosen = "simple";
      }
      throwIfAborted(signal);
    }
    emit({ type: "mode", mode: chosen });
    return { mode: chosen };
  };

  const direct = async () => {
    const answer = await deps.answerSimple({ question, signal });
    throwIfAborted(signal);
    return { result: { mode: "simple", text: answer.text, sources: answer.sources ?? [], invalid: [], plan: null } };
  };

  const planning = async (state) => {
    let { plan } = state;
    if (!plan) {
      const planText = await deps.planner({ question, mode: state.mode, signal });
      throwIfAborted(signal);
      const subquestions = clampSubquestions(parsePlannerOutput(planText) ?? [question], state.mode);
      plan = spendGenerative(createPlan({ question, mode: state.mode, subquestions }));
    }
    emit({ type: "plan", plan });
    return { plan };
  };

  const approval = async ({ plan }) => {
    if (plan.mode === "broad" && approve) {
      const approved = await approve({ plan });
      throwIfAborted(signal);
      if (!approved) return { result: { mode: plan.mode, cancelled: true, plan } };
    }
    // Base workers. Synthesis needs one call, so workers may use at most the base cap minus planner and synthesis.
    const baseRoom = RESEARCH_LIMITS[plan.mode].generative - plan.usage.generative - 1;
    return { queue: pendingSubquestions(plan).slice(0, Math.max(0, baseRoom)) };
  };

  const dispatch = async ({ plan, queue }) => {
    progress = plan;
    if (queue.length > 0) emit({ type: "workers", count: queue.length });
    return { outcomes: null };
  };

  const searchWorker = async ({ item }) => {
    throwIfAborted(signal);
    let findings = [];
    try {
      const result = await deps.worker({ subquestion: item.text, question, signal });
      findings = (result.findings ?? []).filter((f) => String(f.text ?? "").trim());
    } catch (err) {
      if (err?.name === "AbortError" || signal?.aborted) throw err;
      // One failed search must not sink the report: mark it and let the others finish.
      lastFailure = err?.message ?? "";
    }
    throwIfAborted(signal);
    const outcome = { id: item.id, findings };
    progress = applyOutcomes(progress, [outcome]);
    emit({ type: "subquestion", id: item.id, status: findings.length > 0 ? "done" : "failed", plan: progress });
    return { outcomes: [outcome] };
  };

  const collect = async ({ plan, outcomes }) => ({ plan: applyOutcomes(plan, outcomes), queue: [] });

  // Gap check: a Decisions call (not counted as text). A search that ended may still not answer its subquestion,
  // so it always runs. Re-runs only the missing subquestions, once.
  const gapCheck = async ({ plan }) => {
    const allowance = extraWorkerAllowance(plan);
    if (allowance <= 0) return { queue: [] };
    const missing = new Set((await deps.checkCoverage({ question, subquestions: plan.subquestions, signal })) ?? []);
    throwIfAborted(signal);
    const rerun = plan.subquestions.filter((q) => missing.has(q.id) || q.status === "failed").slice(0, allowance);
    if (rerun.length === 0) return { queue: [] };
    let next = { ...plan, usage: { ...plan.usage, extraRoundUsed: true } };
    for (const item of rerun) next = setSubquestionResult(next, item.id, { status: "pending", findings: item.findings });
    return { plan: next, queue: rerun.map((item) => next.subquestions.find((q) => q.id === item.id)) };
  };

  const synthesis = async ({ plan }) => {
    // Without a source the model would write from memory: no report, and every subquestion goes back as failed, so the person can resume it.
    if (!hasSources(plan)) {
      const failed = { ...plan, subquestions: plan.subquestions.map((q) => ({ ...q, status: "failed", findings: [] })) };
      return { result: { mode: plan.mode, text: "", sources: [], invalid: [], plan: failed, noEvidence: true, reason: lastFailure } };
    }
    emit({ type: "synthesis" });
    return { result: await writeReport({ plan, deps, signal }) };
  };

  return new StateGraph(ResearchState)
    .addNode("route", route)
    .addNode("direct", direct)
    .addNode("planning", planning)
    .addNode("approval", approval)
    .addNode("dispatch", dispatch)
    .addNode("searchWorker", searchWorker)
    .addNode("collect", collect)
    .addNode("gapCheck", gapCheck)
    .addNode("synthesis", synthesis)
    .addEdge(START, "route")
    .addConditionalEdges("route", (s) => (s.mode === "simple" && !s.plan ? "direct" : "planning"), ["direct", "planning"])
    .addEdge("direct", END)
    .addEdge("planning", "approval")
    .addConditionalEdges("approval", (s) => (s.result ? END : "dispatch"), ["dispatch", END])
    .addConditionalEdges(
      "dispatch",
      (s) => (s.queue.length > 0 ? s.queue.map((item) => new Send("searchWorker", { item })) : "collect"),
      ["searchWorker", "collect"]
    )
    .addEdge("searchWorker", "collect")
    // After the extra round, extraWorkerAllowance is zero, so gapCheck sends the flow to synthesis.
    .addEdge("collect", "gapCheck")
    .addConditionalEdges("gapCheck", (s) => (s.queue.length > 0 ? "dispatch" : "synthesis"), ["dispatch", "synthesis"])
    .addEdge("synthesis", END)
    .compile();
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
 *   resume   a saved plan (JSON string or object): only pending and failed subquestions run again
 *   approve  async ({ plan }) -> boolean; asked before a "broad" run starts
 *   onEvent  receives progress events: mode, plan, workers, subquestion, synthesis
 *   signal   AbortSignal; cancelling throws an AbortError
 *
 * Returns { mode, text, sources, invalid, plan } or { mode, cancelled: true, plan }.
 * When no search found a source, text is "" and the result also has { noEvidence: true, reason }.
 */
export async function runDeepResearch({ question, deps, mode, resume, approve, onEvent = () => {}, signal }) {
  const graph = buildResearchGraph({ question, deps, mode, resume, approve, emit: (event) => onEvent(event), signal });
  // The signal is checked inside the nodes, so a cancelled run throws the same AbortError as the model calls.
  try {
    const state = await graph.invoke({}, { maxConcurrency: CONCURRENCY });
    return state.result;
  } catch (err) {
    // LangGraph wraps errors from parallel workers: hand the caller the original one.
    if (signal?.aborted) throw abortError();
    throw err?.errors?.[0] ?? err;
  }
}
