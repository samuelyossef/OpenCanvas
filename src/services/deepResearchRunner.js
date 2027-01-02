// Connects the Deep Research orchestrator to the app's existing model calls.
// No new endpoints: routing uses the Decisions call the app already makes, and every text call
// goes through callGeminiTextAPI (Gemini or OpenRouter, whichever the user picked).
import { runDeepResearch } from "./deepResearch.js";
import { RESEARCH_LIMITS } from "../lib/deepResearchPlan.js";
import { DOC_KEY_PREFIX, documentFileNames, documentFindings, followUpPassages, documentAnswers } from "../lib/ragDocuments.js";
import { DOCUMENT_CITATION_RULE } from "../lib/canvasDocumentText.js";
import { t } from "../i18n/index.js";
import { reduceResearchSteps, finishResearchSteps } from "../lib/researchSteps.js";
import { NO_SOURCE_PREFIX } from "../lib/citations.js";
import { missingByRule } from "./deepResearchCoverage.js";

/** Removes [n] markers from a worker's text: its numbers mean nothing outside that call. */
export function stripCitationMarkers(text) {
  return String(text ?? "")
    .replace(/\[\d{1,3}\]/g, "")
    .replace(/ {2,}/g, " ")
    .replace(/ +([.,;:!?])/g, "$1")
    .trim();
}

/**
 * Splits a worker's answer into sentences and keeps, for each [n] source, only the sentences that cite it.
 * A sentence with just markers (e.g. "Fact. [1]") belongs to the sentence before it.
 * Returns Map<n, text>, so each source gets the part of the answer its own sources back up.
 */
export function passagesBySource(text) {
  const entries = [];
  for (const raw of String(text ?? "").split(/(?<=[.!?])\s+|\n+/)) {
    const ids = [...raw.matchAll(/\[(\d{1,3})\]/g)].map((m) => Number(m[1]));
    const visible = stripCitationMarkers(raw);
    if (!visible) {
      if (ids.length && entries.length) entries[entries.length - 1].ids.push(...ids);
      continue;
    }
    if (ids.length) entries.push({ ids, text: visible });
  }
  const passages = new Map();
  for (const { ids, text: sentence } of entries) {
    for (const id of ids) {
      passages.set(id, [passages.get(id), sentence].filter(Boolean).join(" "));
    }
  }
  return passages;
}

/** Maps Decisions complexity (0 to 3) to a research mode. Simple questions stay on the one-call path. */
export function modeFromComplexity(score) {
  const n = Number(score);
  // The score is continuous (1.84, not 2), so each mode takes the values nearest to its level.
  if (!Number.isFinite(n) || n < 1.5) return "simple";
  return n < 2.5 ? "compare" : "broad";
}

/** Words that ask for a comparison, a survey or a trend. Used only when Decisions cannot answer. */
const COMPARE_OR_SURVEY = /compar|diferen|versus|\bvs\.?\b|\bmelhor|\bpior|pr[oó]s e contras|vantagen|desvantagen|panorama|tend[eê]ncia|mercado|principais|levantamento|quais s[aã]o|avan[cç]os|evid[eê]ncia|boas pr[aá]ticas|riscos/i;

/** Mode without Decisions: a comparison or survey word, or a long question, goes to "compare"; the rest is "simple". */
export function localModeFor(question = "") {
  const text = String(question);
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return COMPARE_OR_SURVEY.test(text) || words > 25 ? "compare" : "simple";
}

export function plannerPrompt({ question, mode, documents = [] }) {
  const limit = RESEARCH_LIMITS[mode].workers;
  return [
    `Pergunta do usuário: ${question}`,
    documents.length
      ? `Documentos anexados pelo usuário, que os trabalhadores consultam junto com a web: ${documents.join(", ")}.`
      : "",
    `Quebre a pergunta em até ${limit} subperguntas independentes e pesquisáveis na web, escritas no mesmo idioma da pergunta.`,
    'Responda somente com JSON neste formato: {"subquestions": ["...", "..."]}',
  ].filter(Boolean).join("\n\n");
}

/**
 * The attached document's passages for a question, for the one-call (simple) answer. Same format as a
 * follow-up question in the chat, so the citations [Fonte: ...] are checked the same way. "" when none.
 */
export function documentPassagePrompt(documentIndex, question) {
  const passages = followUpPassages(documentIndex, question)
    .map(({ fileName, where, text }) => `["${fileName}", ${where}]\n${text}`)
    .join("\n\n");
  if (!passages) return "";
  return `\n\nTrechos do documento anexado (responda com base neles e cite a fonte entre colchetes):\n${passages}\n\n${DOCUMENT_CITATION_RULE}`;
}

export function workerPrompt({ subquestion, question = "" }) {
  return [
    `Pesquise na web e responda em até 200 palavras, no mesmo idioma da pergunta original${question ? `: "${question}"` : ""}, a seguinte subpergunta: ${subquestion}`,
    "Diga só o que as fontes sustentam. Se não achar uma resposta confiável, diga isso.",
  ].join("\n\n");
}

/** Asks once for a revision of a text whose citations point to sources that do not exist. */
export function revisePrompt({ question, draft, invalid, validNumbers }) {
  return [
    `Pergunta do usuário: ${question}`,
    `Sua resposta cita fontes que não existem: ${invalid.map((n) => `[${n}]`).join(", ")}. As fontes válidas são ${validNumbers.map((n) => `[${n}]`).join(", ")}.`,
    `Texto anterior:\n\n${draft}`,
    "Reescreva o texto usando somente as fontes válidas, sem inventar fatos nem números. Mantenha o que já estava certo e o idioma da pergunta. Responda só com o texto revisado.",
  ].join("\n\n");
}

export function synthesisPrompt({ question, findings }) {
  const list = findings
    .map((f) => `[${f.n}] ${f.label}\n${f.text}`)
    .join("\n\n");
  return [
    `Pergunta do usuário: ${question}`,
    `Fontes numeradas:\n\n${list}`,
    [
      "Escreva um relatório no mesmo idioma da pergunta do usuário, com estas seções (títulos no mesmo idioma): Resumo executivo (até 3 frases), Análise, Pontos de atenção (o que é incerto ou contraditório) e Fontes.",
      "Cite cada afirmação factual com o número da fonte entre colchetes, como [2]. Use só os números listados acima.",
      "Não invente fontes, números ou datas.",
    ].join("\n"),
  ].join("\n\n");
}

/** Probability from which the documents answer alone and the web is skipped. Not measured yet. */
const DOCUMENTS_ALONE_CUT = 0.8;

/** True when the passages answer the subquestion without the web. The decision model judges; without its answer, the word rule. */
async function documentsAnswer(documentIndex, subquestion, documentsAlone) {
  const found = documentFindings(documentIndex, subquestion);
  if (documentsAlone && found.length) {
    const score = await Promise.resolve().then(() => documentsAlone({ question: subquestion, chunks: found })).catch((err) => {
      if (err?.name === "AbortError") throw err;
      return null;
    });
    if (score !== null) return score >= DOCUMENTS_ALONE_CUT;
  }
  return documentAnswers(documentIndex, subquestion);
}

/**
 * Builds the `deps` object for runDeepResearch.
 * callText({ prompt, search, signal }) -> { text, sources } is the app's text call, bound to the user's model.
 * callDecisions({ prompt, signal }) -> { complexityScore } | null is the app's Decisions call.
 */
export function createResearchDeps({ callText, callDecisions, signal, documentIndex = null, checkCoverage = null, documentsAlone = null }) {
  return {
    decide: async ({ question }) => {
      try {
        const insights = await callDecisions({ prompt: question, signal });
        if (insights?.complexityScore != null) return modeFromComplexity(insights.complexityScore);
      } catch (err) {
        if (err?.name === "AbortError") throw err;
      }
      // Decisions unavailable: a local rule decides, so simple questions do not become 17 to 29 sources.
      return localModeFor(question);
    },

    answerSimple: async ({ question }) => {
      const prompt = `${question}${documentPassagePrompt(documentIndex, question)}`;
      const result = await callText({ prompt, search: true, signal });
      return { text: result.text, sources: toAppSources(result.sources) };
    },

    planner: async ({ question, mode }) => {
      const result = await callText({ prompt: plannerPrompt({ question, mode, documents: documentFileNames(documentIndex) }), search: false, researchRole: "planner", signal });
      return result.text;
    },

    worker: async ({ subquestion, question }) => {
      // The attached documents answer it on their own: no web search and no model call; the passages are the findings.
      if (await documentsAnswer(documentIndex, subquestion, documentsAlone)) {
        return { findings: documentFindings(documentIndex, subquestion) };
      }
      const result = await callText({ prompt: workerPrompt({ subquestion, question }), search: true, researchRole: "worker", signal });
      const summary = stripCitationMarkers(result.text).slice(0, 1200);
      const passages = passagesBySource(result.text);
      // Each source carries only the sentences that cite it. A source with no cited sentence uses its
      // own excerpt; with neither, the summary goes to the first such source only, so it is not repeated.
      let summaryLeft = true;
      const webFindings = [];
      (result.sources || []).forEach((s, i) => {
        if (!s.uri) return;
        const n = s.index ?? s.n ?? i + 1;
        let text = passages.get(n) ?? (s.excerpt ? String(s.excerpt).trim() : "");
        if (!text && summaryLeft) {
          text = summary;
          summaryLeft = false;
        }
        if (!text) return;
        webFindings.push({
          key: s.uri,
          label: s.title || s.domain || s.uri,
          url: s.uri,
          text: text.slice(0, 1200),
          excerpt: s.excerpt ?? null,
        });
      });
      // Passages from the user's documents (OCR) go next to the web findings.
      const docFindings = documentFindings(documentIndex, subquestion);
      const findings = [...webFindings, ...docFindings];
      if (findings.length === 0) {
        return { findings: [{ key: `${NO_SOURCE_PREFIX}${subquestion.slice(0, 80)}`, label: "Sem fonte web", text: summary }] };
      }
      return { findings };
    },

    checkCoverage: checkCoverage ?? (async ({ subquestions }) => missingByRule(subquestions)),

    revise: async ({ question, draft, invalid, validNumbers, signal }) => {
      const result = await callText({ prompt: revisePrompt({ question, draft, invalid, validNumbers }), search: false, researchRole: "synthesis", signal });
      return result.text;
    },

    synthesize: async ({ question, findings }) => {
      const result = await callText({ prompt: synthesisPrompt({ question, findings }), search: false, researchRole: "synthesis", signal });
      return result.text;
    },
  };
}

/** Shape the chat already renders for sources: { index, uri, title, domain }. */
export function toAppSources(sources = []) {
  return (sources || []).map((s, i) => {
    const key = s.uri ?? s.url ?? s.key ?? "";
    const isDoc = String(key).startsWith(DOC_KEY_PREFIX);
    return {
      index: s.index ?? s.n ?? i + 1,
      uri: key,
      title: s.title ?? s.label ?? "",
      domain: isDoc ? "documento" : s.domain ?? "",
      excerpt: s.excerpt ?? null,
    };
  });
}

/**
 * Runs Deep Research for the chat. Returns the same fields the chat reads from callGeminiTextAPI,
 * plus the plan and the mode, so the message can show what happened.
 */
export async function runResearchForChat({
  question,
  callText,
  callDecisions,
  approve,
  documentIndex = null,
  checkCoverage = null,
  documentsAlone = null,
  resume = null,
  onStatus = () => {},
  onSteps = () => {},
  signal,
}) {
  // Steps for the chat: updated as the events arrive, and finished when the run ends.
  let steps = [];
  const pushStep = (event) => {
    steps = reduceResearchSteps(steps, event, t);
    onSteps(steps);
  };
  const baseCoverage = checkCoverage ?? ((args) => missingByRule(args.subquestions));
  const coverageWithSteps = async (args) => {
    const ids = (await baseCoverage(args)) ?? [];
    pushStep({ type: "coverage", missing: ids.length });
    return ids;
  };
  const deps = createResearchDeps({ callText, callDecisions, signal, documentIndex, checkCoverage: coverageWithSteps, documentsAlone });
  let result;
  try {
    result = await runDeepResearch({
    question,
    deps,
    approve,
    resume,
    signal,
    onEvent: (event) => {
      pushStep(event);
      if (event.type === "mode") onStatus(t("research.progress.mode", { mode: t(`research.mode.${event.mode}`) }));
      if (event.type === "plan") onStatus(t("research.progress.plan", { count: event.plan.subquestions.length }));
      if (event.type === "workers") onStatus(t("research.progress.workers", { count: event.count }));
      if (event.type === "subquestion") {
        const done = event.plan.subquestions.filter((q) => q.status !== "pending").length;
        onStatus(t("research.progress.done", { done, total: event.plan.subquestions.length }));
      }
      if (event.type === "synthesis") onStatus(t("research.progress.synthesis"));
    },
    });
  } catch (err) {
    steps = finishResearchSteps(steps, false);
    onSteps(steps);
    throw err;
  }

  steps = finishResearchSteps(steps, !result.cancelled);
  onSteps(steps);
  if (result.cancelled) return { cancelled: true, plan: result.plan || null };
  return {
    text: result.noEvidence ? [t("research.noEvidence"), result.reason].filter(Boolean).join("\n\n") : result.text,
    sources: toAppSources(result.sources),
    researchMode: result.mode,
    plan: result.plan,
    invalidCitations: result.invalid || [],
    steps,
  };
}
