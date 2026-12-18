// Coverage check for Deep Research: does the gathered evidence answer each subquestion?
// Uses a Decisions model on OpenRouter when the user has a key. Otherwise, or when the call fails,
// it falls back to a plain rule: a subquestion with no finding is missing.
import { openRouterDecisions } from "./openrouter.js";
import { toDecisionsQuestions } from "./openrouterDecisions.js";

export const COVERAGE_MODEL = "typesafe/jev-1.16";
export const COVERAGE_FALLBACKS = ["google/gemini-decision-2"];
/** A subquestion counts as answered when the model gives at least this probability. */
export const COVERAGE_THRESHOLD = 0.5;
const MAX_STATE_CHARS = 12000;

/** Missing subquestions by rule: no finding at all. */
export function missingByRule(subquestions) {
  return subquestions.filter((q) => (q.findings || []).length === 0).map((q) => q.id);
}

/** One noul question per subquestion, keyed by its id. */
export function coverageQuestions(subquestions) {
  return Object.fromEntries(
    subquestions.map((q) => [
      q.id,
      {
        type: "noul",
        instructions: `A pesquisa reunida responde à subpergunta: "${q.text}"?`,
        criteria: {
          true_description: "Há fatos concretos na pesquisa que respondem à subpergunta.",
          false_description: "A pesquisa não responde à subpergunta, ou só fala de algo parecido.",
        },
      },
    ])
  );
}

/** The gathered evidence, grouped by subquestion, cut to a safe size. */
export function coverageState(subquestions) {
  const text = subquestions
    .map((q) => {
      const evidence = (q.findings || []).map((f) => `- ${f.label}: ${f.text}`).join("\n") || "(sem achados)";
      return `Subpergunta ${q.id}: ${q.text}\nAchados:\n${evidence}`;
    })
    .join("\n\n");
  return text.length > MAX_STATE_CHARS ? text.slice(0, MAX_STATE_CHARS) : text;
}

/**
 * Builds the coverage function for runResearchForChat.
 * options: { hasOpenRouterKey, call (defaults to openRouterDecisions), signal }
 * Errors other than cancellation and a rejected key fall back to the rule.
 */
export function makeCoverageCheck({ hasOpenRouterKey, call = openRouterDecisions, signal } = {}) {
  return async ({ subquestions }) => {
    if (!hasOpenRouterKey || subquestions.length === 0) return missingByRule(subquestions);
    try {
      const { answers } = await call({
        model: COVERAGE_MODEL,
        fallbacks: COVERAGE_FALLBACKS,
        state: coverageState(subquestions),
        questions: toDecisionsQuestions(coverageQuestions(subquestions)),
        signal,
      });
      return subquestions
        .filter((q) => Number(answers?.[q.id]?.noul ?? 0) < COVERAGE_THRESHOLD)
        .map((q) => q.id);
    } catch (err) {
      if (err?.name === "AbortError" || err?.status === 401) throw err;
      return missingByRule(subquestions);
    }
  };
}
