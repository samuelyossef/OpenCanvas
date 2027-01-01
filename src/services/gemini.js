
import { t, withLanguage } from "../i18n/index.js";
import { attachmentMeta, elapsedMs, logEvent, logFailure, nowMark, traced } from "../lib/activityLog.js";

import { GEMINI_CONTENT_RULES, NANO_BANANA_MODELS, NO_RESPONSE_TEXT } from "../config/constants.js";
import { resolveImagePrompt } from "../lib/imagePrompt.js";

import {
  analyzeGeminiQuotaError,
  cleanGeminiErrorMessage,
  BUSY_RETRY_DELAYS_MS,
  geminiBusyErrorFrom,
  geminiQuotaErrorFrom,
  shouldTryFallbackModel,
} from "./geminiQuota.js";
import { geminiHeaders, getOpenRouterApiKey } from "../config/apiKey.js";
import { isOpenRouterActive } from "../config/modelPrefs.js";
import { getFunctionPrefs, getOpenRouterPrefs } from "../config/openrouterPrefs.js";
import { withUserInstructions } from "../config/userInstructions.js";
import { openRouterDecisions, openRouterGenerate, openRouterImage, openRouterSpeech } from "./openrouter.js";
import { toDecisionsQuestions } from "./openrouterDecisions.js";
import { buildDecisionsText } from "./decisionsInput.js";
import { fetchCatalog, supportsResponseFormat, supportsStructured, supportsVoice } from "./openrouterCatalog.js";
import { keepCatalogCandidates, runWithModelFallback } from "./openrouterRouting.js";
import { fetchWithAttemptTimeout, sendWithReserve } from "./requestAttempt.js";
import { extractUrlsFromText, fileToBase64, formatFileSize, getFileDescriptor, pcm16ToWavBlob, selectGeminiTextModel } from "../lib/utils.js";
import { extractFileText } from "../lib/fileExtraction.js";
import { MAX_EXTRACTED_CHARS } from "../lib/fileFormats.js";
import { spreadsheetSummary } from "../lib/spreadsheetSummary.js";
import { sheetQueryNote } from "../lib/sheetQuery.js";
import { attachmentBody } from "../lib/attachmentBody.js";
import { getOcrEnabled } from "../config/ocrPrefs.js";
import { AGENT_SKILLS, DEFAULT_AGENTS_MD, pickIntentSkill, resolveChatSkillId } from "../config/agents.js";
import { APP_SYSTEM_NOTE, MAX_APP_TOOL_STEPS, nextAppStep, runAppRead } from "./composioApps.js";
import { CONTEXT_MAX_TURNS, formatSummaryForPrompt } from "../lib/conversationMemory.js";
import { buildThinkingConfig, needsTask, thinkingLevelForRole } from "../lib/requestMode.js";
import { chatSkillContext, isDetailedSkill } from "../lib/chatSkillContext.js";
import { MAX_EXCERPT_CHARS } from "../lib/citationView.js";

// 5. SERVIÇOS DE API GEMINI (DECISIONS, TEXTO, PESQUISA, URL, CODE, TTS E NANO BANANA)
// ============================================================================

/** Perguntas da Decisions API, compartilhadas entre Gemini e OpenRouter. */
export const DECISION_QUESTIONS = {
  intent: {
    type: "choice",
    instructions: "What is the primary goal of this user request?",
    criteria: {
      chat: "General conversation, Q&A, explanation, or troubleshooting.",
      document: "Writing or editing a poem, article, essay, report, email, or creative text.",
      image: "Generating, drawing, illustrating, or visually editing a picture, illustration, photo or artwork. Charts, tables, and data visualizations are NOT images: they belong to chat.",
    },
  },
  skill: {
    type: "choice",
    instructions: "Which specialized agent skill best fits this user request?",
    criteria: {
      gemini_dev_expert: "Building with Gemini API, Google AI Studio, SDK @google/genai, or AI agents.",
      research_agent: "In-depth web research, multi-source synthesis, or current facts investigation.",
      data_analyst: "Simple questions and calculations on CSV/JSON datasets, spreadsheets or numbers.",
      deep_data_analysis: "In-depth analysis of a dataset or spreadsheet: trends, segments, anomalies, correlations.",
      data_charts: "Creating a chart from data, or explaining what a chart shows.",
      document_comparison: "Comparing two or more documents, contracts, versions or files and listing the differences.",
      editorial_writer: "Drafting, rewriting, or polishing articles, essays, poems, or structured documents.",
      none: "Casual greeting or simple direct conversation without specialized skill.",
    },
  },
  complexity: {
    type: "score",
    instructions: "Rate the reasoning depth and analytical complexity required.",
    criteria: [
      "Casual greeting or simple direct lookup.",
      "Standard explanation or everyday task.",
      "Structured analysis, multi-step planning, or coding.",
      "Deep research, complex software architecture, or dense synthesis.",
    ],
  },
  needs_live_web: {
    type: "noul",
    instructions: "Does answering accurately require current events, live prices, recent news, or up-to-date web facts?",
    criteria: {
      true_description: "Requires recent or real-time facts from the web.",
      false_description: "Can be answered from general knowledge, creativity, or provided files.",
    },
  },
  open_in_canvas: {
    type: "noul",
    instructions: "Should the generated output be offered as an editable document in a side-by-side Canvas editor?",
    criteria: {
      true_description: "User asked to write/draft a poem, story, letter, article, plan, or structured artifact.",
      false_description: "Conversational reply, quick answer, or workspace status check.",
    },
  },
  wants_structured_table: {
    type: "noul",
    instructions: "Does the request ask for a side-by-side comparison, matrix, or structured tabular breakdown of non-literary data?",
    criteria: {
      true_description: "Analytical comparison, benchmark, schedule, or structured dataset breakdown.",
      false_description: "Poems, stories, casual chat, or narrative explanations.",
    },
  },
};

/** Converts responses from any provider into the object the App already consumes. */
function normalizeDecisionAnswers(answers) {
  if (!answers) return null;
  const intentConfidence = Number(answers.intent?.confidence || 0);
  const complexityScore = Number(answers.complexity?.score ?? 1);
  const complexityConfidence = Number(answers.complexity?.confidence || 0);
  const needsLiveWeb = Number(answers.needs_live_web?.noul || 0) >= 0.72;
  const openInCanvas = Number(answers.open_in_canvas?.noul || 0) >= 0.68;
  const wantsStructuredTable = Number(answers.wants_structured_table?.noul || 0) >= 0.75;

  return {
    intent: answers.intent?.choice || "chat",
    intentConfidence,
    selectedSkill:
      answers.skill?.choice &&
      answers.skill.choice !== "none" &&
      Number(answers.skill?.confidence || 0) >= 0.6
        ? answers.skill.choice
        : null,
    complexityScore,
    complexityConfidence,
    needsLiveWeb,
    openInCanvas,
    wantsStructuredTable,
    summaryBadge: `Decision 1 (${Math.round(Math.max(intentConfidence, complexityConfidence) * 100)}%)`,
  };
}

/**
 * Evaluates in a single parallel forward pass (with 0 output tokens via gemini-decision-1):
 * - intent (choice): chat | document | image
 * - skill (choice): the modular skill best suited on demand
 * - complexity (score 0..3): nível de profundidade analítica
 * - needs_live_web (noul): necessidade de pesquisa na web em tempo real
 * - open_in_canvas (noul): suitability for opening as an artifact in the Canvas
 * - wants_structured_table (noul): whether a comparison or structured data would benefit from a table
 * Supports text + multimodal attachments (images and PDFs) and silently returns null
 * when the /decisions endpoint is not available in the environment.
 */
export function callGeminiDecisionsAPI(args) {
  return traced("decisions", "Decisions (Gemini)", () => callGeminiDecisionsAPIImpl(args), {
    anexos: attachmentMeta(args?.files),
  });
}

async function callGeminiDecisionsAPIImpl({ prompt, files = [], signal }) {
  // Só texto: os anexos entram pelo nome (ver decisionsInput.js). Sem texto e sem anexo não há o que avaliar.
  const summaryText = buildDecisionsText(prompt, files.map((f) => f.name));
  if (!summaryText) return null;

  // With a key and a model chosen in the Decisions tab, OpenRouter takes over; if it fails, it falls back to the local rules.
  const decisionsPrefs = getFunctionPrefs("decisions");
  if (isOpenRouterActive(getOpenRouterApiKey()) && decisionsPrefs.model) {
    try {
      const { answers } = await openRouterDecisions({
        model: decisionsPrefs.model,
        fallbacks: decisionsPrefs.fallbacks || [],
        state: summaryText,
        questions: toDecisionsQuestions(DECISION_QUESTIONS),
        routing: getOpenRouterPrefs().routing,
        signal,
      });
      return normalizeDecisionAnswers(answers);
    } catch (err) {
      // An invalid key (401) and cancellation stop the flow: they do not fall back to the local rules.
      if (err?.name === "AbortError" || err?.status === 401) throw err;
      return null;
    }
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/decisions`,
      {
        method: "POST",
        headers: geminiHeaders(),
        body: JSON.stringify({
          model: "gemini-decision-1",
          input: summaryText,
          questions: DECISION_QUESTIONS,
        }),
        signal,
      }
    );

    if (!response.ok) {
      logEvent({ level: "warn", category: "decisions", message: `Decisions (Gemini) respondeu ${response.status}`, details: { status: response.status } });
      return null;
    }
    const data = await response.json();
    return normalizeDecisionAnswers(data?.answers);
  } catch {
    return null;
  }
}

/** The error a failed text call throws, with the provider's message. */
async function textCallFailure(response, useOpenRouter) {
  if (useOpenRouter) {
    const failure = new Error(await openRouterFailureMessage(response));
    failure.status = response.status;
    return failure;
  }
  if (response.status === 429) {
    const quotaError = new Error(QUOTA_MESSAGE);
    quotaError.status = 429;
    return quotaError;
  }
  const errText = await response.text().catch(() => "");
  const apiError = new Error(`Erro na API (${response.status}): ${errText || "Falha ao gerar resposta"}`);
  apiError.status = response.status;
  return apiError;
}

const QUOTA_MESSAGE =
  "Cota da sua chave Gemini esgotada (429), inclusive no modelo reserva. Aguarde alguns minutos ou confira limites e faturamento em https://aistudio.google.com/rate-limit.";

const openRouterQuotaMessage =
  "Limite do OpenRouter atingido (429). Aguarde um pouco ou escolha outro modelo nas Configurações.";

/** Clear message for an OpenRouter error: names the model that failed last and the reason, without raw JSON. */
export async function openRouterFailureMessage(response) {
  const model = response.headers?.get?.("x-openrouter-model") || "";
  const text = await response.text().catch(() => "");
  let detail = "";
  try {
    detail = JSON.parse(text)?.error?.message || "";
  } catch {
    /* body is not JSON */
  }
  const onModel = model ? ` no modelo ${model}` : "";
  const reason = detail ? `: ${detail}` : ".";
  if (response.status === 401) return "Chave do OpenRouter recusada (401). Confira a chave em Modelos e roteadores.";
  if (response.status === 429) return `Limite do OpenRouter atingido (429)${onModel}. Aguarde um pouco ou escolha outro modelo nas Configurações.`;
  if (response.status === 400) return `O OpenRouter recusou o pedido (400)${onModel}${reason}`;
  return `OpenRouter respondeu ${response.status}${onModel}${reason}`;
}

/** Builds a source from a groundingChunk. Returns null if there is no URL. */
function buildSource(chunk, index) {
  const uri = chunk?.web?.uri;
  if (!uri) return null;
  const host = hostnameOf(uri);
  // Grounding returns redirect links; their host does not identify the source.
  const domain = host === "vertexaisearch.cloud.google.com" ? "" : host;
  const title = (chunk.web?.title || "").trim() || domain || "Fonte";
  // Text of the page, when the search returns it (OpenRouter does): the reference card quotes it.
  const excerpt = String(chunk.web?.excerpt || "").trim().slice(0, MAX_EXCERPT_CHARS);
  return { index, uri, title, domain, ...(excerpt ? { excerpt } : {}) };
}

function hostnameOf(uri) {
  try {
    return new URL(uri).hostname.replace(/^www\./, "");
  } catch {
    return uri;
  }
}

/**
 * Insere marcadores [n] no texto nos pontos indicados por groundingSupports.
 * Os offsets são de bytes UTF-8, então o trabalho é feito sobre bytes.
 * Processes from end to start so earlier offsets stay valid.
 */
export function addCitationMarkers(text, supports = []) {
  if (!text || !Array.isArray(supports) || supports.length === 0) return text;
  const enc = new TextEncoder();
  let bytes = enc.encode(text);
  const usable = supports
    .filter(
      (s) =>
        Number.isInteger(s?.segment?.endIndex) &&
        Array.isArray(s.groundingChunkIndices) &&
        s.groundingChunkIndices.length > 0
    )
    .sort((a, b) => b.segment.endIndex - a.segment.endIndex);

  for (const s of usable) {
    const end = Math.min(Math.max(s.segment.endIndex, 0), bytes.length);
    const marker = enc.encode(" " + s.groundingChunkIndices.slice(0, 3).map((i) => `[${i + 1}]`).join(""));
    const merged = new Uint8Array(bytes.length + marker.length);
    merged.set(bytes.subarray(0, end), 0);
    merged.set(marker, end);
    merged.set(bytes.subarray(end), end + marker.length);
    bytes = merged;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Sends multimodal messages to Gemini with support for:
 * - Histórico conversacional, AGENTS.md e SKILL.md carregadas sob demanda (Progressive Disclosure)
 * - Telemetria de raciocínio (thought: true) e etapas do agente em tempo real
 * - Ferramentas nativas: Google Search, URL Context, Python Code Execution
 * - Human-in-the-Loop governance for external write actions
 */
/** Chamada de chat: o início e as tentativas são registrados no fluxo; aqui entram falhas e cancelamentos. */
export async function callGeminiTextAPI(args) {
  const startedAt = nowMark();
  try {
    return await callGeminiTextAPIImpl(args);
  } catch (err) {
    logFailure("chat", "Chat", err, startedAt);
    throw err;
  }
}

async function callGeminiTextAPIImpl({
  prompt,
  // An instruction of the app that goes with the message. It does not count when choosing model, reasoning and skills.
  promptNote = "",
  // What the person wrote, when `prompt` also carries text added by the app (passages, sheet cells). Only it picks the skill.
  skillPrompt = prompt,
  history = [],
  contextSummary = null,
  files = [],
  modelChoice = "Auto",
  search = false,
  research = false,
  isIncrementalEdit = false,
  decisionInsights = null,
  agentsMd = DEFAULT_AGENTS_MD,
  enabledSkills = {},
  onAgentStep = null,
  systemInstruction = "",
  appTools = null,
  // "planner", "worker" or "synthesis" when the call comes from Deep Research; sets how much it thinks in Auto.
  researchRole = null,
  signal,
}) {
  const chosen = selectGeminiTextModel(
    modelChoice,
    prompt,
    files.length > 0,
    search,
    research,
    isIncrementalEdit,
    decisionInsights
  );
  const selected = {
    ...chosen,
    thinkingLevel: thinkingLevelForRole({ modelChoice, researchRole, thinkingLevel: chosen.thinkingLevel }),
  };
  // OpenRouter is text-only here: Gemini's URL Context, Code Execution and Search stay off.
  const useOpenRouter = isOpenRouterActive(getOpenRouterApiKey());
  const useOtherProvider = useOpenRouter;
  const skillContext = chatSkillContext(files);
  // Thinking and agent skills run only when the message needs a task (any provider and model, Auto included).
  const taskNeeded = needsTask({
    prompt,
    files,
    search,
    research,
    isIncrementalEdit,
    hasSystemInstruction: Boolean(systemInstruction),
    // With files attached, a short request ("o que mudou?") may need a detailed skill that the text alone does not show.
    hasIntentSkill:
      Boolean(pickIntentSkill(skillPrompt, enabledSkills)) ||
      isDetailedSkill(resolveChatSkillId({ ...skillContext, prompt: skillPrompt, enabledSkills })),
    decisionComplexity: decisionInsights?.complexityScore ?? 0,
  });
  const basic = !taskNeeded;
  const thinkingLevel = taskNeeded ? selected.thinkingLevel : "MINIMAL";
  const chatPrefs = getFunctionPrefs("chat");
  const orRouting = getOpenRouterPrefs().routing;
  const apiModel = useOpenRouter ? chatPrefs.model : selected.apiModel;
  const fallbackApiModel = useOtherProvider ? null : selected.fallbackApiModel;
  let resolvedLabel = useOpenRouter ? `OpenRouter · ${apiModel}` : selected.resolvedLabel;
  const chatStartedAt = nowMark();
  const provedor = useOpenRouter ? "OpenRouter" : "Gemini";
  logEvent({
    category: "chat",
    message: `Chat iniciado · ${provedor} · ${apiModel}`,
    details: { provedor, modelo: apiModel, reserva: useOpenRouter ? chatPrefs.fallbacks : fallbackApiModel, anexos: attachmentMeta(files), busca: search, pesquisa: research },
  });
  let reportedEffectiveModel = null;
  // Shows in the agent step the model OpenRouter actually used (it may differ from the chosen one after a fallback).
  const applyEffectiveModel = (data) => {
    if (!useOpenRouter || !data?.model || data.model === reportedEffectiveModel) return;
    reportedEffectiveModel = data.model;
    resolvedLabel = `OpenRouter · ${data.model}`;
    onAgentStep?.({ type: "route", label: `Modelo utilizado: ${resolvedLabel}` });
  };

  onAgentStep?.({
    type: "route",
    label: taskNeeded ? `Modelo selecionado: ${resolvedLabel} (thinking: ${thinkingLevel})` : `Modelo selecionado: ${resolvedLabel}`,
  });

  const contents = history
    .slice(-CONTEXT_MAX_TURNS)
    .filter((item) => item.text)
    .map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.text }],
    }));

  const hasTabularOrStructuredData = skillContext.hasTabularData;
  const userParts = [];
  // Resumo do que saiu do histórico: vai junto da mensagem atual, para não quebrar a alternância de papéis.
  if (contextSummary?.trim()) userParts.push({ text: formatSummaryForPrompt(contextSummary) });

  for (const f of files) {
    const desc = getFileDescriptor(f);
    if (desc.category === "image" || desc.category === "pdf" || desc.category === "audio") {
      const data = await fileToBase64(f);
      // The name goes only to OpenRouter, where the PDF becomes text and is cited by it. Gemini reads it below.
      userParts.push({ inlineData: { mimeType: desc.mimeType, data, ...(useOpenRouter ? { displayName: f.name } : {}) } });
      userParts.push({
        text: `[Arquivo ${desc.label} anexado: "${f.name}" (${formatFileSize(f.size)})]`,
      });
      if (getOcrEnabled()) {
        // OCR local: o texto das imagens e das páginas escaneadas vai junto, com a fonte de cada trecho.
        const { ocrAttachment } = await import("./ocr/ocrAttachments.js");
        const ocr = await ocrAttachment(f, desc.category);
        if (ocr.error) {
          userParts.push({ text: `[OCR local não foi possível para "${f.name}": ${ocr.error}]` });
        } else if (ocr.block) {
          userParts.push({ text: ocr.block });
        }
      }
    } else {
      // Texto, código, planilhas e documentos Office viram texto extraído localmente.
      const extracted = await extractFileText(f).catch((err) => ({ text: "", error: err?.message }));
      if (extracted.text) {
        // Texto longo: vão os trechos que casam com a pergunta, não só o começo (ver attachmentBody.js).
        const { body, truncated: cut } = attachmentBody(extracted.text, String(prompt ?? ""), MAX_EXTRACTED_CHARS);
        const prefix =
          desc.category === "csv"
            ? `Planilha/Dados ${desc.label} ("${f.name}")`
            : desc.category === "json"
            ? `Dados estruturados JSON ("${f.name}")`
            : desc.category === "office"
            ? `Documento ${desc.label} ("${f.name}")`
            : `Arquivo ${desc.label} ("${f.name}")`;
        const truncated = cut
          ? `\n[trecho truncado: ${body.length} de ${extracted.text.length} caracteres enviados, com os trechos mais relevantes para a pergunta]`
          : "";
        // Planilha grande: o texto acima cabe só uma fração das linhas, então vai junto um resumo calculado sobre todas.
        // Planilha grande: o resumo calculado sobre todas as linhas vem antes do trecho, com o nome de cada grupo em cada linha.
        const summary = spreadsheetSummary(extracted.text, { singleSheet: desc.category === "csv" });
        // Consulta calculada: quando a pergunta nomeia uma medida, uma operação e um valor, o resultado vai junto, sem chamada ao modelo.
        const queryNote = sheetQueryNote(extracted.text, String(prompt ?? ""), { singleSheet: desc.category === "csv" });
        const summaryBlock =
          summary || queryNote
            ? `\n${queryNote ? `Consulta calculada sobre todas as linhas (use este resultado na resposta):\n${queryNote}\n` : ""}${summary ? `Resumo calculado sobre todas as linhas. Use estes números para somas, médias e totais; em cada linha de grupo, o número vem depois do nome do grupo:\n${summary}\n` : ""}`
            : "";
        userParts.push({
          text: `${prefix}:${summaryBlock}\n\`\`\`${desc.label.toLowerCase()}\n${body}\n\`\`\`${truncated}`,
        });
        if (extracted.notice) userParts.push({ text: `[Aviso sobre "${f.name}": ${extracted.notice}]` });
      } else {
        userParts.push({
          text: `[Não foi possível ler "${f.name}": ${extracted.error || "arquivo sem texto"}]`,
        });
      }
    }
  }

  userParts.push({ text: [prompt || (userParts.length === 0 ? "Olá" : ""), promptNote].filter(Boolean).join("\n\n") });
  contents.push({ role: "user", parts: userParts.filter((p) => p.text !== "" || p.inlineData) });

  const detectedUrls = extractUrlsFromText(prompt);
  const activeTools = [];
  const activeBadges = [];
  // On-demand selection (progressive disclosure) of the most suitable SKILL.md
  const resolvedSkillId = resolveChatSkillId({
    // A simple question about a file runs without reasoning, but still gets the skill that reads that file.
    basic: basic && files.length === 0,
    research,
    ...skillContext,
    prompt: skillPrompt,
    enabledSkills,
    decisionSkill: decisionInsights?.selectedSkill ?? null,
  });

  const activeSkill = resolvedSkillId
    ? AGENT_SKILLS.find((s) => s.id === resolvedSkillId)
    : null;

  if (activeSkill) {
    activeBadges.push(`Skill: ${activeSkill.slug}`);
    onAgentStep?.({
      type: "skill",
      label: `Skill carregada sob demanda: ${activeSkill.name} (${activeSkill.slug}/SKILL.md)`,
    });
  }

  // Apps conectados (Composio) tem prioridade sobre as ferramentas implícitas (busca automática, URL, Python).
  // A busca só fica ativa se a pessoa a ligou de propósito (search ou research).
  const appsWanted = Array.isArray(appTools) && appTools.length > 0 && !search && !research;

  // Stable tool order to maximize implicit context caching
  const autoWebSearch = !appsWanted && Boolean(decisionInsights?.needsLiveWeb);
  const implicitUrls = appsWanted ? [] : detectedUrls;
  if (search || research || implicitUrls.length > 0 || autoWebSearch) {
    activeTools.push({ google_search: {} });
    if (autoWebSearch && !search && !research) {
      activeBadges.push("Auto Search");
    }
  }
  // URL Context e Code Execution só existem na API do Gemini.
  if (implicitUrls.length > 0 && !useOtherProvider) {
    activeTools.push({ url_context: {} });
    activeBadges.push("URL Context");
  }
  if (hasTabularOrStructuredData && !useOtherProvider && !appsWanted) {
    activeTools.push({ code_execution: {} });
    activeBadges.push("Python Sandbox");
  }

  // Apps conectados (Composio) entra só quando nenhuma outra ferramenta está ativa: Gemini não recebe busca e funções juntas.
  const useAppTools = appsWanted && activeTools.length === 0;
  if (useAppTools) {
    activeTools.push({ functionDeclarations: appTools });
    activeBadges.push("Apps conectados (Composio)");
  }

  // Static prefix in parts[0] (editorial rules + AGENTS.md) for cache hits of up to 95%
  const basePrompt = systemInstruction || `${GEMINI_CONTENT_RULES}\n\n${agentsMd}`;
  // With its own systemInstruction (Canvas), the output format remains its own.
  const researchPrompt = systemInstruction
    ? "investigue múltiplas perspectivas e sintetize evidências antes de aplicar as alterações."
    : "investigue múltiplas perspectivas, sintetize evidências e entregue um relatório estruturado, completo e claro, no idioma da mensagem do usuário.";
  const staticSystemPrompt = research
    ? `${basePrompt}\n\nModo Deep Research ativo: ${researchPrompt}`
    : basePrompt;

  const systemParts = [{ text: staticSystemPrompt }];
  // Tells the model which search it really has, so it does not invent tools (or say search is off without trying).
  if (activeTools.some((tool) => tool.google_search)) {
    systemParts.push({
      text: "A busca na web está ativa nesta resposta. Use-a antes de afirmar fatos atuais e cite cada fonte usada com [n]. Cite só nomes de ferramentas que estão nesta conversa; não invente serviços de busca nem diga que a busca está indisponível sem tentar.",
    });
  }
  if (useAppTools) systemParts.push({ text: APP_SYSTEM_NOTE });
  if (activeSkill) {
    systemParts.push({
      text:
        `Habilidade especializada ativa (${activeSkill.slug}/SKILL.md):\n${activeSkill.skillMd}` +
        // The Canvas and the sheet editor read the reply as JSON: a skill must not change that format.
        (systemInstruction ? "\n\nO formato de resposta pedido acima continua valendo: use a skill só para o conteúdo." : ""),
    });
  }
  const basePayload = {
    contents,
    systemInstruction: {
      parts: withLanguage(withUserInstructions(systemParts)),
    },
    generationConfig: {
      thinkingConfig: buildThinkingConfig({ enabled: taskNeeded, thinkingLevel: selected.thinkingLevel }),
    },
    ...(activeTools.length > 0 ? { tools: activeTools } : {}),
  };

  const routeTrace = [];
  // Pages of long PDFs that did not fit in the text sent: the answer cannot cite them.
  const unsentPages = [];
  const sendWithRetry = async (payloadToSend, modelName) => {
    if (useOpenRouter) {
      return openRouterGenerate(payloadToSend, modelName, signal, {
        fallbacks: chatPrefs.fallbacks,
        routing: orRouting,
        onRoute: (label) => routeTrace.push(label),
        onUnsentPages: (pages) => unsentPages.push(...pages),
      });
    }
    // Sem resposta (queda de rede ou tempo esgotado) ou 403/404/429/503 passam ao modelo reserva.
    const postGemini = (targetModel) =>
      fetchWithAttemptTimeout(
        fetch,
        `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent`,
        { method: "POST", headers: geminiHeaders(), body: JSON.stringify(payloadToSend) },
        { signal }
      );
    const { response: res, model: usedModel } = await sendWithReserve({
      send: postGemini,
      model: modelName,
      reserve: fallbackApiModel,
      reserveStatuses: [403, 404, 429, 503],
      onFallback: ({ modelo, reserva, status, motivo }) => {
        logEvent({
          level: "warn",
          category: "chat",
          message: status
            ? `Gemini respondeu ${status} em ${modelo}; passando para ${reserva}`
            : t("svc.geminiNoResponse", { model: modelo, reason: motivo, next: reserva }),
          details: status ? { status, modelo, reserva } : { motivo, modelo, reserva },
        });
      },
    });
    activeEndpointModel = usedModel;
    return res;
  };

  let activeEndpointModel = apiModel;
  let payload = basePayload;
  let response = await sendWithRetry(payload, activeEndpointModel);
  let urlContextUsed = implicitUrls.length > 0 && !useOtherProvider;
  let codeExecutionUsed = hasTabularOrStructuredData && !useOtherProvider && !appsWanted;

  // 400 fallback: first remove only thinkingConfig; if it persists, also remove
  // URL Context e Code Execution. 
  // With OpenRouter, the 400 is already handled in the client itself (without reasoning); retrying here would redo the whole chain.
  if (!useOtherProvider && !response.ok && response.status === 400) {
    logEvent({ level: "warn", category: "chat", message: `${provedor} respondeu 400 em ${activeEndpointModel}; repetindo sem thinkingConfig`, details: { status: 400, modelo: activeEndpointModel } });
    const { thinkingConfig: _omitThinking, ...restGenConfig } = basePayload.generationConfig;
    payload = { ...basePayload, generationConfig: restGenConfig };
    response = await sendWithRetry(payload, activeEndpointModel);

    if (!response.ok && response.status === 400 && (urlContextUsed || codeExecutionUsed)) {
      const tools = activeTools.filter((tool) => !tool.url_context && !tool.code_execution);
      payload = { ...payload, tools: tools.length > 0 ? tools : undefined };
      response = await sendWithRetry(payload, activeEndpointModel);
      urlContextUsed = false;
      codeExecutionUsed = false;
    }
  }

  if (!response.ok) throw await textCallFailure(response, useOpenRouter);

  let data = await response.json();
  applyEffectiveModel(data);

  // Apps conectados (Composio): leituras rodam aqui e voltam ao modelo; um envio ou rascunho para e espera a confirmação da pessoa.
  let pendingAction = null;
  const appTrace = [];
  // Chamadas idênticas na mesma mensagem rodam uma vez só; o resultado é reaproveitado.
  const appCache = new Map();
  const runAppCalls = (calls) =>
    Promise.all(
      calls.map((call) => {
        const key = `${call.name}:${JSON.stringify(call.args ?? {})}`;
        if (!appCache.has(key)) appCache.set(key, runAppRead(call, { signal }));
        return appCache.get(key);
      })
    );
  const pushAppTurn = (modelParts, calls, results) => {
    appTrace.push(...calls.map((call) => ({ type: "route", title: `Apps conectados (Composio): ${call.name}` })));
    contents.push({ role: "model", parts: modelParts });
    contents.push({
      role: "user",
      parts: calls.map((call, i) => ({ functionResponse: { name: call.name, response: results[i] } })),
    });
  };
  for (let step = 0; useAppTools && step < MAX_APP_TOOL_STEPS; step += 1) {
    const modelParts = data?.candidates?.[0]?.content?.parts || [];
    const next = nextAppStep(modelParts, `app-${Date.now()}-${step}`);
    if (next.kind === "done") break;
    if (next.kind === "confirm") {
      pendingAction = next.pendingAction;
      break;
    }
    pushAppTurn(modelParts, next.calls, await runAppCalls(next.calls));
    response = await sendWithRetry(payload, activeEndpointModel);
    if (!response.ok) throw await textCallFailure(response, useOpenRouter);
    data = await response.json();
    applyEffectiveModel(data);
  }
  // Limite de rodadas atingido e o modelo ainda pede ferramentas: roda essas chamadas e pede a resposta em texto,
  // sem ferramentas. Sem isso a resposta chega vazia e a pessoa vê "Não foi possível gerar uma resposta".
  if (useAppTools && !pendingAction) {
    const lastParts = data?.candidates?.[0]?.content?.parts || [];
    const last = nextAppStep(lastParts, `app-${Date.now()}-final`);
    if (last.kind === "confirm") {
      pendingAction = last.pendingAction;
    } else if (last.kind === "answer") {
      pushAppTurn(lastParts, last.calls, await runAppCalls(last.calls));
      contents.push({
        role: "user",
        parts: [{ text: "Você já tem os resultados das ferramentas acima. Responda agora em texto, sem chamar mais ferramentas." }],
      });
      response = await sendWithRetry(
        { ...payload, toolConfig: { functionCallingConfig: { mode: "NONE" } } },
        activeEndpointModel
      );
      if (!response.ok) throw await textCallFailure(response, useOpenRouter);
      data = await response.json();
      applyEffectiveModel(data);
    }
  }
  const usage = data?.usageMetadata;
  const modeloResposta = data?.model || activeEndpointModel;
  logEvent({
    category: "chat",
    message: `Resposta recebida · ${provedor} · ${modeloResposta}`,
    details: {
      provedor,
      modelo: modeloResposta,
      duracaoMs: elapsedMs(chatStartedAt),
      tokens: usage ? { entrada: usage.promptTokenCount, saida: usage.candidatesTokenCount, total: usage.totalTokenCount } : undefined,
    },
  });
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const collectedThoughts = [];
  const agentTrace = [...routeTrace.map((title) => ({ type: "route", title })), ...appTrace];

  if (activeSkill) {
    agentTrace.push({
      type: "skill",
      title: `Skill carregada: ${activeSkill.name}`,
      detail: `${activeSkill.slug}/SKILL.md`,
    });
  }

  // The reasoning text is shown only for a task that needs thinking; a basic turn keeps it out of the chat.
  const extractThoughtsFromParts = (partList) => {
    if (!taskNeeded) return;
    for (const p of partList) {
      if (p.thought && typeof p.text === "string" && p.text.trim()) {
        collectedThoughts.push(p.text.trim());
        onAgentStep?.({
          type: "thought",
          label: "Raciocínio do agente atualizado",
          thoughtPreview: p.text.trim(),
        });
      }
    }
  };

  extractThoughtsFromParts(parts);

  const rawText = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("");

  // Search sources (Google Search grounding). Each source's index is the same
  // used in the [n] citations in the text, so it is stored together with the source.
  const groundingMetadata = candidate?.groundingMetadata;
  const chunks = groundingMetadata?.groundingChunks || [];
  const sources = chunks.map((c, idx) => buildSource(c, idx + 1)).filter(Boolean);
  // Only cites indexes that became sources, so there is no [n] without a link in the list.
  const supports = (groundingMetadata?.groundingSupports || []).map((s) => ({
    ...s,
    groundingChunkIndices: s.groundingChunkIndices?.filter((i) => chunks[i]?.web?.uri),
  }));

  // Citações [n] no texto, a partir de groundingSupports (offsets em bytes UTF-8).
  const text = addCitationMarkers(rawText, supports).trim();

  return {
    text: text || (pendingAction ? t("apps.pendingLead") : NO_RESPONSE_TEXT),
    resolvedLabel: [
      resolvedLabel,
      activeEndpointModel !== apiModel ? `reserva ${activeEndpointModel}` : "",
      activeBadges
        .filter((b) => (urlContextUsed || b !== "URL Context") && (codeExecutionUsed || b !== "Python Sandbox"))
        // The connected-apps badge shows only when an app call actually ran.
        .filter((b) => appTrace.length > 0 || b !== "Apps conectados (Composio)")
        .join(" + "),
    ]
      .filter(Boolean)
      .join(" · "),
    sources,
    hasUrlContext: urlContextUsed,
    hasCodeExecution: codeExecutionUsed,
    thoughts: collectedThoughts.join("\n\n"),
    agentTrace,
    activeSkill,
    pendingAction,
    unsentPages,
  };
}

/**
 * Executa ações rápidas no documento do Canvas utilizando Saída Estruturada
 * (responseSchema JSON) e Model Pairing rápido (gemini-4-hydrogen / LOW).
 */
export function callGeminiStructuredCanvasAction(args) {
  return traced("canvas", "Ação do Canvas", () => callGeminiStructuredCanvasActionImpl(args));
}

async function callGeminiStructuredCanvasActionImpl({ title, content, actionInstruction, signal }) {
  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Título atual: ${title || "Sem título"}\n\nConteúdo atual:\n${content}\n\nInstrução editorial: ${actionInstruction}`,
          },
        ],
      },
    ],
    systemInstruction: {
      parts: withLanguage(
        withUserInstructions([
          {
            text: "Você é um editor sênior. Aplique a transformação solicitada preservando a clareza e retorne estritamente no schema JSON definido.",
          },
        ])
      ),
    },
    generationConfig: {
      responseMimeType: "application/json",
      thinkingConfig: { thinkingLevel: "LOW" },
      responseSchema: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          content: { type: "STRING" },
          summaryOfChanges: { type: "STRING" },
        },
        required: ["title", "content", "summaryOfChanges"],
      },
    },
  };

  const urlForCanvasModel = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  let response;
  let compatibilityWarning = "";
  const useOpenRouter = isOpenRouterActive(getOpenRouterApiKey());
  if (useOpenRouter) {
    const canvasPrefs = getFunctionPrefs("canvas");
    // The Canvas requests JSON: fallbacks without structured output are removed before sending.
    const chatCatalog = await fetchCatalog("chat", { signal }).catch(() => []);
    response = await openRouterGenerate(payload, canvasPrefs.model, signal, {
      fallbacks: keepCatalogCandidates(chatCatalog, canvasPrefs.fallbacks, supportsStructured),
      routing: getOpenRouterPrefs().routing,
      onAgentStep: (step) => {
        if (step?.compatibilityWarning) compatibilityWarning = step.label;
      },
    });
  } else {
    // Mesmo critério do chat: sem resposta (rede ou tempo esgotado) ou 403/404/429/503 vão ao reserva.
    const postCanvas = (model) =>
      fetchWithAttemptTimeout(
        fetch,
        urlForCanvasModel(model),
        { method: "POST", headers: geminiHeaders(), body: JSON.stringify(payload) },
        { signal }
      );
    const { response: first, model: usedCanvasModel } = await sendWithReserve({
      send: postCanvas,
      model: "gemini-4-hydrogen",
      reserve: "gemini-3-flash-preview",
      reserveStatuses: [403, 404, 429, 503],
      onFallback: ({ modelo, reserva, status, motivo }) => {
        logEvent({
          level: "warn",
          category: "canvas",
          message: status
            ? `Canvas: Gemini respondeu ${status} em ${modelo}; passando para ${reserva}`
            : t("svc.canvasGeminiNoResponse", { model: modelo, reason: motivo, next: reserva }),
          details: status ? { status, modelo, reserva } : { motivo, modelo, reserva },
        });
      },
    });
    response = first;
    let activeUrl = urlForCanvasModel(usedCanvasModel);

    if (!response.ok && response.status === 400) {
      const { thinkingConfig: _omitThinking, ...restGenConfig } = payload.generationConfig;
      response = await fetchWithAttemptTimeout(
        fetch,
        activeUrl,
        { method: "POST", headers: geminiHeaders(), body: JSON.stringify({ ...payload, generationConfig: restGenConfig }) },
        { signal }
      );
    }
  }

  const warningSuffix = compatibilityWarning ? `\n${compatibilityWarning}` : "";
  if (!response.ok) {
    if (response.status === 429) {
      throw new Error(`${useOpenRouter ? openRouterQuotaMessage : QUOTA_MESSAGE}${warningSuffix}`);
    }
    const errText = await response.text().catch(() => "");
    throw new Error(`Erro ao transformar documento (${response.status}): ${errText}${warningSuffix}`);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.find((p) => p.text && !p.thought)?.text || "{}";
  const result = JSON.parse(rawText);
  return compatibilityWarning ? { ...result, compatibilityWarning } : result;
}

/**
 * Synthesizes text into spoken audio using the Gemini TTS model
 * (gemini-3.8-flash-tts with automatic fallback to 3.8-flash-lite-tts and 2.5-flash-preview-tts)
 * and returns an Object URL ready for playback in the browser.
 */
export async function callGeminiTTSAPI({ text, voiceName = "Aoede", signal }) {
  const cleanText = String(text || "").replace(/[#*`>_~]/g, "").trim().slice(0, 3500);
  if (!cleanText) throw new Error("Não há texto disponível para leitura.");

  // OpenRouter only takes over voice when the function has a chosen model; otherwise it stays on Gemini.
  const speech = getFunctionPrefs("speech");
  if (isOpenRouterActive(getOpenRouterApiKey()) && speech.model) {
    // Voice via OpenRouter: the voice is sent only if chosen; the format comes from the model/preference.
    const responseFormat = speech.responseFormat || "mp3";
    const catalog = await fetchCatalog("speech", { signal }).catch(() => []);
    const compatible = (id) => {
      if (!catalog.length) return true;
      const model = catalog.find((m) => m.id === id);
      return Boolean(model) && supportsVoice(model, speech.voice) && supportsResponseFormat(model, responseFormat);
    };
    try {
      const { result: blob } = await runWithModelFallback({
        modelIds: [speech.model, ...speech.fallbacks],
        isCompatible: compatible,
        request: (model) =>
          openRouterSpeech({
            model,
            input: cleanText,
            voice: speech.voice || undefined,
            responseFormat,
            routing: getOpenRouterPrefs().routing,
            signal,
          }),
        signal,
      });
      return URL.createObjectURL(blob);
    } catch (err) {
      if (err?.code === "NO_COMPATIBLE_MODEL") {
        throw new Error("Nenhum modelo de voz escolhido aceita esta voz ou formato. Ajuste em Configurações > OpenRouter > Voz.", { cause: err });
      }
      throw err;
    }
  }

  const buildPayload = (ttsModel) => ({
    contents: [{ parts: [{ text: cleanText }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
    },
    model: ttsModel,
  });

  const ttsCandidates = [
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
    "gemini-2.5-flash-preview-tts",
  ];

  let response = null;
  for (const modelId of ttsCandidates) {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
      {
        method: "POST",
        headers: geminiHeaders(),
        body: JSON.stringify(buildPayload(modelId)),
        signal,
      }
    );
    if (response.ok) break;
    if (response.status !== 404 && response.status !== 403 && response.status !== 400) break;
  }

  if (!response || !response.ok) {
    const errText = await response?.text().catch(() => "");
    throw new Error(`Erro TTS (${response?.status || 500}): ${errText || "Falha ao sintetizar voz"}`);
  }

  const data = await response.json();
  const part = data?.candidates?.[0]?.content?.parts?.[0];
  const audioData = part?.inlineData?.data;
  const mimeType = part?.inlineData?.mimeType || "audio/L16;rate=24000";

  if (!audioData) throw new Error("A API não retornou dados de áudio.");

  const rateMatch = mimeType.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  const wavBlob = pcm16ToWavBlob(audioData, sampleRate);
  return URL.createObjectURL(wavBlob);
}

/** Waits before retrying; cancels together with the abort signal. */
function waitForRetry(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true }
    );
  });
}

/** Throws the image error: quota (429) becomes a GeminiQuotaError; everything else comes out without raw JSON. */
function throwNanoBananaError(status, errText, modelId) {
  const quotaError = geminiQuotaErrorFrom(status, errText, modelId);
  if (quotaError) throw quotaError;
  const busyError = geminiBusyErrorFrom(status);
  if (busyError) throw busyError;
  throw new Error(`Erro Nano Banana (${status}): ${cleanGeminiErrorMessage(errText) || "Falha ao gerar imagem"}`);
}

/**
 * Gera ou edita imagens utilizando os modelos Nano Banana (multimodal TEXT + IMAGE),
 * aceitando imagens de referência anexadas ou a imagem anterior do histórico.
 */
export function callNanoBananaImageAPI(args) {
  return traced("imagem", "Imagem (Gemini)", () => callNanoBananaImageAPIImpl(args), { anexos: attachmentMeta(args?.files) });
}

async function callNanoBananaImageAPIImpl({
  prompt,
  files = [],
  previousImageBase64 = null,
  previousImageMimeType = "image/png",
  imageModel = "gemini-nano-banana-3",
  aspectRatio = null,
  imageSize = null,
  signal,
}) {
  const imagePrefs = getFunctionPrefs("image");
  const hasInputImages = files.length > 0 || Boolean(previousImageBase64);
  const text = resolveImagePrompt(prompt, hasInputImages);
  if (isOpenRouterActive(getOpenRouterApiKey()) && imagePrefs.model) {
    return generateImageWithOpenRouter({ prompt: text, files, previousImageBase64, previousImageMimeType, signal });
  }
  const parts = [];

  if (files.length > 0) {
    for (const f of files) {
      if (f.type.startsWith("image/")) {
        parts.push({ inlineData: { mimeType: f.type, data: await fileToBase64(f) } });
      }
    }
  } else if (previousImageBase64) {
    parts.push({
      inlineData: { mimeType: previousImageMimeType, data: previousImageBase64 },
    });
  }

  parts.push({ text });

  const generationConfig = { responseModalities: ["TEXT", "IMAGE"] };
  const imageConfig = {};
  if (aspectRatio) imageConfig.aspectRatio = aspectRatio;
  if (imageSize) imageConfig.imageSize = imageSize;
  if (Object.keys(imageConfig).length) generationConfig.imageConfig = imageConfig;

  const payload = {
    contents: [{ role: "user", parts }],
    generationConfig,
  };

  const modelMeta = NANO_BANANA_MODELS.find((m) => m.id === imageModel) || NANO_BANANA_MODELS[0];
  const postImage = (modelId) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`, {
      method: "POST",
      headers: geminiHeaders(),
      body: JSON.stringify(payload),
      signal,
    });

  // 503 (high demand) retries the same model with increasing delays. Never retries 429.
  const postWithBusyRetry = async (modelId) => {
    for (let attempt = 0; ; attempt++) {
      const res = await postImage(modelId);
      if (res.status !== 503 || attempt >= BUSY_RETRY_DELAYS_MS.length) return res;
      await waitForRetry(BUSY_RETRY_DELAYS_MS[attempt], signal);
    }
  };

  let response = await postWithBusyRetry(modelMeta.id);
  // Id of the model that actually answered: it may be the reserve after a quota or availability error.
  let answeredId = modelMeta.id;
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    const quota = analyzeGeminiQuotaError(response.status, errText, modelMeta.id);
    const hasFallback = Boolean(modelMeta.fallbackId) && modelMeta.fallbackId !== modelMeta.id;
    // Zero quota on the plan: the fallback has none either, so it does not retry.
    if (!shouldTryFallbackModel({ quota, hasFallback })) throwNanoBananaError(response.status, errText, modelMeta.id);

    response = await postWithBusyRetry(modelMeta.fallbackId);
    answeredId = modelMeta.fallbackId;
    if (!response.ok) {
      const fallbackErrText = await response.text().catch(() => "");
      throwNanoBananaError(response.status, fallbackErrText, modelMeta.fallbackId);
    }
  }

  const data = await response.json();
  const resParts = data?.candidates?.[0]?.content?.parts || [];
  let imageUrl = "";
  let rawBase64 = "";
  let mimeType = "image/png";
  let caption = "";

  for (const p of resParts) {
    if (p.inlineData?.data) {
      rawBase64 = p.inlineData.data;
      mimeType = p.inlineData.mimeType || "image/png";
      imageUrl = `data:${mimeType};base64,${rawBase64}`;
    } else if (p.text) {
      caption += p.text;
    }
  }

  if (!imageUrl) throw new Error("O modelo não retornou uma imagem.");

  // The name shown must be the model that generated the image, not the one the user chose.
  const answeredMeta = NANO_BANANA_MODELS.find((m) => m.id === answeredId) || modelMeta;
  const modelName = answeredMeta.name || "Nano Banana 3";
  const switchNote =
    answeredId !== modelMeta.id
      ? `Modelo usado: ${modelName}. ${modelMeta.name || "O modelo escolhido"} está sem cota ou indisponível agora, então usei o reserva.`
      : "";
  const baseCaption = caption.trim() || `Imagem gerada com ${modelName}.`;

  return {
    imageUrl,
    rawBase64,
    mimeType,
    caption: switchNote ? `${baseCaption}\n\n${switchNote}` : baseCaption,
    modelName,
    fallbackFrom: answeredId !== modelMeta.id ? modelMeta.name : "",
  };
}


/**
 * Image via OpenRouter. Editing (with references) requires a model that declares reference support.
 * Tries the primary and then the chosen fallbacks, but never goes past authentication,
 * credits or privacy: those errors are shown with the real message.
 */
export function generateImageWithOpenRouter(args) {
  return traced("imagem", "Imagem (OpenRouter)", () => generateImageWithOpenRouterImpl(args), { anexos: attachmentMeta(args?.files) });
}

async function generateImageWithOpenRouterImpl({ prompt, files, previousImageBase64, previousImageMimeType, signal }) {
  const imagePrefs = getFunctionPrefs("image");
  const references = [];
  for (const f of files.filter((f) => String(f.type || "").startsWith("image/"))) {
    references.push(`data:${f.type};base64,${await fileToBase64(f)}`);
  }
  // Same rule as Gemini: with attachments, the chat's previous image is not included as a reference.
  if (!files.length && previousImageBase64) references.push(`data:${previousImageMimeType};base64,${previousImageBase64}`);
  prompt = resolveImagePrompt(prompt, references.length > 0);

  // Only editing needs the image catalog; without it, openRouterImage rejects the references.
  const catalog = references.length ? await fetchCatalog("image", { signal }) : undefined;
  const result = await openRouterImage({
    model: imagePrefs.model,
    fallbacks: imagePrefs.fallbacks,
    prompt,
    inputReferences: references,
    catalog,
    routing: getOpenRouterPrefs().routing,
    signal,
  });

  const rawBase64 = result.dataUrl.split(",")[1] || "";
  return {
    imageUrl: result.dataUrl,
    rawBase64,
    mimeType: result.mediaType,
    caption: `Imagem gerada com ${result.model}.`,
    modelName: result.model,
    model: result.model,
  };
}
