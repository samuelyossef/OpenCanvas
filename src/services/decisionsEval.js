// Scoring of the routing evaluation (dev page /?eval=decisions). Pure: runs in Node.
// A "raw" holds what one source said about a case, before any threshold; null means not answered.
import { AGENT_SKILLS, resolveChatSkillId } from "../config/agents.js";
import { chatSkillContext } from "../lib/chatSkillContext.js";
import { readChoice, readNoul, readScore, ROUTING_THRESHOLDS } from "../lib/decisionAnswers.js";
import { shouldGenerateImage } from "../lib/intentRouting.js";
import { getFileDescriptor, isDocumentWorthy } from "../lib/utils.js";

/** gemini-decision-1 is what the app used before gemini-decision-2: the others are compared against it. */
export const EVAL_MODELS = ["google/gemini-decision-1", "google/gemini-decision-2", "typesafe/jev-1.16", "liquid/d1.3"];

export const EVAL_QUESTIONS = [
  { id: "intent", label: "intenção" },
  { id: "image", label: "imagem", threshold: ROUTING_THRESHOLDS.image },
  { id: "skill", label: "skill", threshold: ROUTING_THRESHOLDS.skill },
  { id: "complexity", label: "complexidade" },
  { id: "web", label: "web", threshold: ROUTING_THRESHOLDS.web },
  { id: "canvas", label: "Canvas", threshold: ROUTING_THRESHOLDS.canvas },
];

const ALL_SKILLS = AGENT_SKILLS.map((skill) => skill.id);

export function readRouting(answers = {}) {
  const choice = (answer) => {
    const read = readChoice(answer);
    return read && { value: read.choice, confidence: read.confidence ?? 0 };
  };
  return {
    intent: choice(answers.intent),
    skill: choice(answers.skill),
    complexity: readScore(answers.complexity)?.score ?? null,
    web: readNoul(answers.needs_live_web),
    canvas: readNoul(answers.open_in_canvas),
  };
}

/** What the app decides from the request alone, without Decisions. */
export function localRaw({ text, files = [] }) {
  const attached = files.map((name) => ({ name }));
  const image = shouldGenerateImage({
    promptText: text,
    hasImageFile: attached.some((file) => getFileDescriptor(file).category === "image"),
  });
  // A short plain reply, so that only the words of the request decide.
  const canvas = isDocumentWorthy(text, "x".repeat(160));
  const skill = resolveChatSkillId({ ...chatSkillContext(attached), prompt: text });
  return {
    intent: { value: image ? "image" : canvas ? "document" : "chat", confidence: 1 },
    skill: { value: skill ?? "none", confidence: 1 },
    complexity: null,
    web: 0,
    canvas: canvas ? 1 : 0,
  };
}

function predict(id, raw, threshold) {
  if (id === "image") return raw.intent && raw.intent.value === "image" && raw.intent.confidence >= threshold;
  if (id === "intent") return raw.intent?.value ?? null;
  if (id === "skill") return raw.skill && (raw.skill.confidence >= threshold ? raw.skill.value : "none");
  if (id === "complexity") return raw.complexity === null ? null : Math.round(raw.complexity);
  return raw[id] === null ? null : raw[id] >= threshold;
}

function expected(id, testCase, offered) {
  if (id === "image") return testCase.intent === "image";
  if (id === "skill") return offered.includes(testCase.skill) ? testCase.skill : "none";
  return testCase[id];
}

/** Right answers over the cases that have a raw. offered: the skills that source could name. */
export function score(question, cases, raws, threshold = question.threshold, offered = ALL_SKILLS) {
  const result = { right: 0, total: 0, unanswered: 0 };
  for (const testCase of cases) {
    const raw = raws[testCase.id];
    if (!raw) continue;
    const got = predict(question.id, raw, threshold);
    result.total += 1;
    if (got === null) result.unanswered += 1;
    else if (got === expected(question.id, testCase, offered)) result.right += 1;
  }
  return result;
}

/** Best threshold on the given cases; among equals, the closest to the current one. */
export function bestThreshold(question, cases, raws, offered = ALL_SKILLS) {
  let best = { threshold: question.threshold, right: score(question, cases, raws, question.threshold, offered).right };
  for (let step = 5; step <= 95; step += 1) {
    const threshold = step / 100;
    const { right } = score(question, cases, raws, threshold, offered);
    const closer = Math.abs(threshold - question.threshold) < Math.abs(best.threshold - question.threshold);
    if (right > best.right || (right === best.right && closer)) best = { threshold, right };
  }
  return best.threshold;
}

/** Median and 95th percentile (nearest rank) of the response times. */
export function timing(times) {
  if (!times.length) return { median: null, p95: null };
  const sorted = [...times].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  const median = sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { median, p95: sorted[Math.ceil(sorted.length * 0.95) - 1] };
}
