// Reads one answer of a Decisions response. null means "not answered" (refusal, missing or
// unexpected shape), which callers must not read as "no". Pure: runs in Node.

/**
 * Cuts applied to the routing answers, measured on gemini-decision-2 and jev-1.16 with the evaluation page
 * (/?eval=decisions). complexity is the confidence the Auto mode needs to follow the score. The skill cut was measured
 * with seven skills offered; every enabled skill goes now, so measure it again.
 */
export const ROUTING_THRESHOLDS = { skill: 0.9, web: 0.72, canvas: 0.53, image: 0.78, complexity: 0.75 };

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
 * reports a spread-aware `confidence` instead, and the app's cut was measured on the probability.
 */
export function readScore(answer) {
  const read = answerOf(answer, "score");
  if (!Number.isFinite(read?.score)) return null;
  const levels = Object.values(read.probabilities || {}).filter(Number.isFinite);
  return { score: read.score, confidence: levels.length ? Math.max(...levels) : numberOr(read.confidence) };
}

/** An extraction answer. A null `value` means the document does not have the field; a null result, no answer. */
export function readExtract(answer, type) {
  const read = answerOf(answer, `extract_${type}`);
  if (read?.value === undefined) return null;
  const { value, confidence, span } = read;
  return { value, confidence: numberOr(confidence), span: Array.isArray(span) && Number.isFinite(span[0]) ? span : null };
}
