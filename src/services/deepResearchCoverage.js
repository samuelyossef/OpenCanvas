// Coverage check for Deep Research: does the gathered evidence answer each subquestion?
// Asks Decisions on the active provider. A subquestion with no answer follows a plain rule:
// it is missing when it has no finding.
import { readNoul } from "../lib/decisionAnswers.js";
import { decide } from "./decisions.js";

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

/** The gathered evidence, grouped by subquestion. Each one gets an equal share of the safe size, so none is left out. */
export function coverageState(subquestions) {
  const share = Math.floor(MAX_STATE_CHARS / Math.max(1, subquestions.length)) - 2; // 2: the blank line between them
  return subquestions
    .map((q) => {
      const evidence = (q.findings || []).map((f) => `- ${f.label}: ${f.text}`).join("\n") || "(sem achados)";
      return `Subpergunta ${q.id}: ${q.text}\nAchados:\n${evidence}`.slice(0, share);
    })
    .join("\n\n");
}

/**
 * Builds the coverage function for runResearchForChat.
 * options: { call (defaults to decide), signal }
 * Cancellation and a rejected key are passed on.
 */
export function makeCoverageCheck({ call = decide, signal } = {}) {
  return async ({ subquestions }) => {
    if (subquestions.length === 0) return [];
    const result = await call({
      task: "coverage",
      state: coverageState(subquestions),
      questions: coverageQuestions(subquestions),
      signal,
    });
    const byRule = new Set(missingByRule(subquestions));
    return subquestions
      .filter((q) => {
        const probability = readNoul(result?.answers?.[q.id]);
        return probability === null ? byRule.has(q.id) : probability < COVERAGE_THRESHOLD;
      })
      .map((q) => q.id);
  };
}
