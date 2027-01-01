// Pure helpers for the OpenRouter Decisions API. No browser imports: they run in Node.
import { MAX_FALLBACKS } from "./openrouterRouting.js";

/**
 * Perguntas no formato do Gemini usam `true_description`/`false_description`; a Decisions API do
 * OpenRouter espera `true`/`false` nas mesmas perguntas do tipo noul.
 */
export function toDecisionsQuestions(questions) {
  return Object.fromEntries(
    Object.entries(questions || {}).map(([key, question]) => {
      if (question?.type !== "noul" || !question.criteria) return [key, question];
      const { true_description, false_description, ...rest } = question.criteria;
      return [
        key,
        {
          ...question,
          criteria: {
            ...rest,
            ...(true_description ? { true: true_description } : {}),
            ...(false_description ? { false: false_description } : {}),
          },
        },
      ];
    })
  );
}

/** Models in attempt order: primary first, then fallbacks, no repeats, at most 1 + MAX_FALLBACKS. */
export function decisionCandidates(model, fallbacks = []) {
  return [...new Set([model, ...fallbacks].filter(Boolean))].slice(0, 1 + MAX_FALLBACKS);
}

// HTTP statuses that allow trying the next model (rate limits, conflicts, and server errors).
const RETRYABLE_STATUS = new Set([400, 402, 403, 404, 408, 409, 413, 422, 429]);

export function isRetryableDecisionStatus(status) {
  if (!Number.isFinite(status)) return false;
  return RETRYABLE_STATUS.has(status) || (status >= 500 && status < 600);
}
