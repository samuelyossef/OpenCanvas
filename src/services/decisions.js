// One door to the Decisions API: active provider, privacy, time limit, cost log and failure.
// Decisions only advises: when there is no useful answer, the caller applies its local rule.
import { geminiHeaders, getGeminiApiKey, getOpenRouterApiKey } from "../config/apiKey.js";
import { isDecisionsEnabled, isOpenRouterActive } from "../config/modelPrefs.js";
import { getFunctionPrefs } from "../config/openrouterPrefs.js";
import { logEvent } from "../lib/activityLog.js";
import { openRouterDecisions } from "./openrouter.js";
import { fetchCatalog } from "./openrouterCatalog.js";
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
  // Value questions (extract_*): only OpenRouter has them, and the model of the Decisions tab may not.
  extract: { timeoutMs: 60000, manual: true, model: "cloudflare/clairic", fallbacks: ["liquid/d1.2"] },
};

/** cloudflare/clairic, US$ per input token. */
export const EXTRACT_PRICE_PER_TOKEN = 0.1 / 1e6;

// gemini-decision-2, US$ per input token on the paid tier.
const GEMINI_PRICE_PER_TOKEN = 0.1 / 1e6;

/** US$ per input token of the Decisions model in use, to estimate a run before it starts. null when unknown. */
export async function decisionsPrice({ signal } = {}) {
  if (!isOpenRouterActive(getOpenRouterApiKey())) return GEMINI_PRICE_PER_TOKEN;
  const model = getFunctionPrefs("decisions").model || OPENROUTER_MODEL;
  try {
    const listed = (await fetchCatalog("decisions", { signal })).find((m) => m.id === model)?.pricing?.prompt;
    // A negative price in the catalog means "variable".
    return listed != null && Number(listed) >= 0 ? Number(listed) : null;
  } catch {
    return null;
  }
}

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

function askOpenRouter({ state, questions, signal, timeoutMs, model }) {
  const chosen = model ? TASKS.extract : getFunctionPrefs("decisions");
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
 * task: "routing" | "search" | "citations" | "coverage" | "column" | "extract". questions use the Gemini format.
 * Returns { answers, model, provider, usage, truncated }, or null when there is no useful answer.
 * Cancellation and a rejected key (401) are errors.
 */
export async function decide({ task, state, questions, signal }) {
  const { timeoutMs, manual, model: fixed } = TASKS[task];
  if (!manual && !isDecisionsEnabled()) return null;
  const openRouter = isOpenRouterActive(getOpenRouterApiKey());
  if (!openRouter && (fixed || !getGeminiApiKey())) return null;

  const provider = openRouter ? "openrouter" : "gemini";
  const startedAt = Date.now();
  try {
    const ask = openRouter ? askOpenRouter : askGemini;
    const { answers, model, usage, truncated } = await ask({ state, questions, signal, timeoutMs, model: fixed });
    if (!answers || !Object.keys(answers).length) return null;
    if (!manual) {
      const ms = Date.now() - startedAt;
      logEvent({
        category: "decisions",
        message: t("log.decisionDone", { task, model, ms }),
        details: { tarefa: task, modelo: model, duracaoMs: ms, custo: usage?.cost ?? null },
      });
    }
    return { answers, model, provider, usage, truncated };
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
