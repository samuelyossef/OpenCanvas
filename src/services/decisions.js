// One door to the Decisions API: active provider, privacy, time limit, cost log and failure.
// Decisions only advises: when there is no useful answer, the caller applies its local rule.
import { geminiHeaders, getGeminiApiKey, getOpenRouterApiKey } from "../config/apiKey.js";
import { isDecisionsEnabled, isOpenRouterActive } from "../config/modelPrefs.js";
import { getFunctionPrefs } from "../config/openrouterPrefs.js";
import { logEvent } from "../lib/activityLog.js";
import { openRouterDecisions } from "./openrouter.js";
import { toDecisionsQuestions } from "./openrouterDecisions.js";
import { fetchBuffered, fetchWithAttemptTimeout } from "./requestAttempt.js";
import { t } from "../i18n/index.js";

const GEMINI_MODEL = "gemini-decision-2";
const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta/decisions";
/** Used with OpenRouter when no model is chosen in the Decisions tab. */
export const OPENROUTER_MODEL = "typesafe/jev-1.16";
export const OPENROUTER_FALLBACKS = ["google/gemini-decision-2"];

// timeoutMs is per model attempt. manual: the person clicked, so the Decisions switch does not
// apply and the caller logs one total instead of one line per request.
const TASKS = {
  routing: { timeoutMs: 1500 },
  coverage: { timeoutMs: 8000 },
  search: { timeoutMs: 3000 },
  // Runs after the answer is on screen, so nobody waits for it.
  citations: { timeoutMs: 8000 },
  column: { timeoutMs: 15000, manual: true },
};

async function askGemini({ state, questions, signal, timeoutMs }) {
  const response = await fetchWithAttemptTimeout(
    fetchBuffered,
    URL_GEMINI,
    { method: "POST", headers: geminiHeaders(), body: JSON.stringify({ model: GEMINI_MODEL, input: state, questions }) },
    { signal, timeoutMs }
  );
  if (!response.ok) {
    const error = new Error(response.status === 401 ? t("svc.decisionsKeyRejected") : `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  const data = await response.json();
  return { answers: data?.answers, model: data?.model || GEMINI_MODEL, usage: data?.usage };
}

function askOpenRouter({ state, questions, signal, timeoutMs }) {
  const chosen = getFunctionPrefs("decisions");
  return openRouterDecisions({
    model: chosen.model || OPENROUTER_MODEL,
    fallbacks: chosen.model ? chosen.fallbacks : OPENROUTER_FALLBACKS,
    state,
    questions: toDecisionsQuestions(questions),
    signal,
    timeoutMs,
  });
}

/**
 * task: "routing" | "search" | "citations" | "coverage" | "column". questions use the Gemini format.
 * Returns { answers, model, provider, usage }, or null when there is no useful answer.
 * Cancellation and a rejected key (401) are errors.
 */
export async function decide({ task, state, questions, signal }) {
  const { timeoutMs, manual } = TASKS[task];
  if (!manual && !isDecisionsEnabled()) return null;
  const openRouter = isOpenRouterActive(getOpenRouterApiKey());
  if (!openRouter && !getGeminiApiKey()) return null;

  const provider = openRouter ? "openrouter" : "gemini";
  const startedAt = Date.now();
  try {
    const ask = openRouter ? askOpenRouter : askGemini;
    const { answers, model, usage } = await ask({ state, questions, signal, timeoutMs });
    if (!answers || !Object.keys(answers).length) return null;
    if (!manual) {
      const ms = Date.now() - startedAt;
      logEvent({
        category: "decisions",
        message: t("log.decisionDone", { task, model, ms }),
        details: { tarefa: task, modelo: model, duracaoMs: ms, custo: usage?.cost ?? null },
      });
    }
    return { answers, model, provider, usage };
  } catch (err) {
    if (err?.name === "AbortError" || err?.status === 401) throw err;
    logEvent({
      level: "warn",
      category: "decisions",
      message: t("log.decisionFailed", { task, msg: err?.message || t("svc.unknownError") }),
      details: { tarefa: task, provedor: provider, status: err?.status ?? null, duracaoMs: Date.now() - startedAt },
    });
    return null;
  }
}
