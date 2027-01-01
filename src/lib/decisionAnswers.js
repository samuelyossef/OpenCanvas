// Reads one answer of a Decisions response. null means "not answered" (refusal, missing or
// unexpected shape), which callers must not read as "no". Pure: runs in Node.

/** Cuts applied to the routing answers. The evaluation page (/?eval=decisions) sweeps them. */
export const ROUTING_THRESHOLDS = { skill: 0.6, web: 0.72, canvas: 0.68, image: 0.78 };

const answerOf = (answer, type) => (answer && (!answer.type || answer.type === type) ? answer : null);
const numberOr = (value, fallback = null) => (Number.isFinite(value) ? value : fallback);

/** Without `confidence` (optional in the API), the probability of the winner stands in for it. */
function confidenceOf(answer, key) {
  const values = Object.values(answer.probabilities || {}).filter(Number.isFinite);
  return numberOr(answer.confidence, numberOr(answer.probabilities?.[key], values.length ? Math.max(...values) : null));
}

export function readNoul(answer) {
  return numberOr(answerOf(answer, "noul")?.noul);
}

export function readChoice(answer) {
  const read = answerOf(answer, "choice");
  return typeof read?.choice === "string" && read.choice ? { choice: read.choice, confidence: confidenceOf(read, read.choice) } : null;
}

/**
 * confidence is the probability of the most likely level when the probabilities come: Gemini Decision 2
 * reports a spread-aware `confidence` instead, on another scale than the app's cut was made for.
 */
export function readScore(answer) {
  const read = answerOf(answer, "score");
  if (!Number.isFinite(read?.score)) return null;
  const levels = Object.values(read.probabilities || {}).filter(Number.isFinite);
  return { score: read.score, confidence: levels.length ? Math.max(...levels) : numberOr(read.confidence) };
}
