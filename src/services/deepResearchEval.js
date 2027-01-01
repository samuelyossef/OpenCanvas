// Helpers for the Deep Research evaluation (dev page). Pure: the page wires the model calls.
import { hardCap } from "../lib/deepResearchPlan.js";
import { localModeFor } from "./deepResearchRunner.js";

/** Model used for the first evaluation run, chosen by Sam. */
export const EVAL_MODEL = "deepseek/deepseek-v4.1-flash-1214";

const CITATION = /\[(\d{1,3})\]/g;

/** Wraps a text call and counts how many were made, so each question can be checked against its cap. */
export function makeCallCounter(callText) {
  let count = 0;
  return {
    callText: async (args) => {
      count += 1;
      return callText(args);
    },
    count: () => count,
  };
}

/**
 * Automatic checks for one question. `result` is what runResearchForChat returned (or undefined on error).
 * `expectedMode` comes from the question file; `calls` is the text calls made for this question.
 */
export function scoreRun({ expectedMode, result, calls, error = null }) {
  const sources = Array.isArray(result?.sources) ? result.sources : [];
  const domains = new Set(sources.map((s) => s.domain).filter(Boolean));
  const text = String(result?.text ?? "");
  const cap = hardCap(result?.researchMode || expectedMode);
  return {
    failed: Boolean(error),
    modeGot: result?.researchMode ?? null,
    modeMatch: Boolean(result?.researchMode) && result.researchMode === expectedMode,
    calls,
    cap,
    withinCap: calls <= cap,
    citations: (text.match(CITATION) || []).length,
    invalidCitations: Array.isArray(result?.invalidCitations) ? result.invalidCitations.length : 0,
    sources: sources.length,
    domains: domains.size,
  };
}

/** Totals for the summary line of the page. */
export function summarize(rows) {
  const done = rows.filter((r) => !r.failed);
  return {
    total: rows.length,
    failed: rows.length - done.length,
    modeMatches: done.filter((r) => r.modeMatch).length,
    withinCap: done.filter((r) => r.withinCap).length,
    invalidCitations: done.reduce((sum, r) => sum + r.invalidCitations, 0),
    calls: rows.reduce((sum, r) => sum + r.calls, 0),
  };
}

/**
 * Offline check, no model: the local mode rule (used when Decisions cannot answer) against the expected mode
 * of each question. "broad" has no local rule, so a broad question counts as a match when it gets "compare".
 */
export function offlineModeReport(questions = []) {
  const rows = questions.map((q) => {
    const got = localModeFor(q.text);
    const expected = q.mode === "broad" ? "compare" : q.mode;
    return { id: q.id, expected: q.mode, got, match: got === expected };
  });
  return { total: rows.length, matches: rows.filter((r) => r.match).length, mismatches: rows.filter((r) => !r.match) };
}
