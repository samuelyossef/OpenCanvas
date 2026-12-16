
import { attachmentMeta, elapsedMs, logEvent, logFailure, nowMark, traced } from "../lib/activityLog.js";
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Archive,
  ArchiveRestore,
  ArrowUp,
  ArrowUpDown,
  ArrowDown,
  BookOpen,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Mail,
  Maximize2,
  MessageSquare,
  Mic,
  PenLine,
  Plug,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sheet,
  ShieldAlert,
  Sparkles,
  Square,
  Table2,
  Telescope,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Info,
  CheckCheck,
} from "lucide-react";

import { GEMINI_CONTENT_RULES, NANO_BANANA_MODELS } from "../config/constants.js";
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
import { toDecisionsQuestions, toDecisionsState } from "./openrouterDecisions.js";
import {
  fetchCatalog,
  supportsImageEdit,
  supportsResponseFormat,
  supportsStructured,
  supportsVoice,
} from "./openrouterCatalog.js";
import { keepCatalogCandidates, runWithModelFallback } from "./openrouterRouting.js";
import { fetchWithAttemptTimeout, sendWithReserve } from "./requestAttempt.js";
import { extractUrlsFromText, fileToBase64, formatFileSize, getFileDescriptor, pcm16ToWavBlob, selectGeminiTextModel } from "../lib/utils.js";
import { extractFileText } from "../lib/fileExtraction.js";
import { MAX_EXTRACTED_CHARS } from "../lib/fileFormats.js";
import { AGENT_SKILLS, DEFAULT_AGENTS_MD, GOOGLE_MCP_FUNCTION_DECLARATIONS, GOOGLE_MCP_SERVERS, MCP_WRITE_TOOL_NAMES, executeGoogleMcpToolCall } from "../mcp/googleMcp.js";

// 5. SERVIÇOS DE API GEMINI (DECISIONS, TEXTO, PESQUISA, URL, CODE, TTS E NANO BANANA)
// ============================================================================

/** Perguntas da Decisions API, compartilhadas entre Gemini e OpenRouter. */
const DECISION_QUESTIONS = {
  intent: {
    type: "choice",
    instructions: "What is the primary goal of this user request?",
    criteria: {
      chat: "General conversation, Q&A, explanation, or troubleshooting.",
      document: "Writing or editing a poem, article, essay, report, email, or creative text.",
      image: "Generating, drawing, illustrating, or visually editing a picture, illustration, photo or artwork. Charts, tables, and data visualizations are NOT images: they belong to chat.",
      workspace: "Interacting with Google Drive, Gmail, Calendar, Docs, or Sheets.",
    },
  },
  skill: {
    type: "choice",
    instructions: "Which specialized agent skill best fits this user request?",
    criteria: {
      gemini_dev_expert: "Building with Gemini API, Google AI Studio, SDK @google/genai, MCP, or AI agents.",
      research_agent: "In-depth web research, multi-source synthesis, or current facts investigation.",
      data_analyst: "Analyzing CSV/JSON datasets, spreadsheets, numbers, or Python calculations.",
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

/** Converte as respostas de qualquer provedor no objeto que o App já consome. */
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
 * Avalia em um único forward pass paralelo (com 0 tokens de saída via gemini-decision-1):
 * - intent (choice): chat | document | image | workspace
 * - skill (choice): habilidade modular mais adequada sob demanda
 * - complexity (score 0..3): nível de profundidade analítica
 * - needs_live_web (noul): necessidade de pesquisa na web em tempo real
 * - open_in_canvas (noul): adequação para abertura como artefato no Canvas
 * - wants_structured_table (noul): se comparação ou dados estruturados se beneficiam de tabela
 * Suporta texto + anexos multimodais (imagens e PDFs) e retorna null silenciosamente
 * caso o endpoint /decisions não esteja disponível no ambiente.
 */
export function callGeminiDecisionsAPI(args) {
  return traced("decisions", "Decisions (Gemini)", () => callGeminiDecisionsAPIImpl(args), {
    anexos: attachmentMeta(args?.files),
  });
}

async function callGeminiDecisionsAPIImpl({ prompt, files = [], signal }) {
  const cleanPrompt = String(prompt || "").trim();
  const attachmentNames = files.map((f) => f.name).filter(Boolean);
  if (!cleanPrompt && files.length === 0) return null;

  const summaryText = attachmentNames.length
    ? `${cleanPrompt || "Avalie os arquivos anexados."}\n[Arquivos anexados: ${attachmentNames.join(", ")}]`
    : cleanPrompt;

  const inputBlocks = [{ type: "text", text: summaryText }];

  for (const f of files.slice(0, 3)) {
    const desc = getFileDescriptor(f);
    if ((desc.category === "image" || desc.category === "pdf") && f.size <= 8 * 1024 * 1024) {
      try {
        const base64Data = await fileToBase64(f);
        if (base64Data) {
          inputBlocks.push({
            type: desc.category === "pdf" ? "document" : "image",
            inline_data: {
              mime_type: desc.mimeType,
              data: base64Data,
            },
          });
        }
      } catch {
        // segue com o contexto textual caso a leitura do arquivo falhe
      }
    }
  }

  // Com chave e modelo escolhido na aba Decisions, o OpenRouter assume; se falhar, volta às regras locais.
  const decisionsPrefs = getFunctionPrefs("decisions");
  if (isOpenRouterActive(getOpenRouterApiKey()) && decisionsPrefs.model) {
    try {
      const { answers } = await openRouterDecisions({
        model: decisionsPrefs.model,
        fallbacks: decisionsPrefs.fallbacks || [],
        state: toDecisionsState(inputBlocks),
        questions: toDecisionsQuestions(DECISION_QUESTIONS),
        routing: getOpenRouterPrefs().routing,
        signal,
      });
      return normalizeDecisionAnswers(answers);
    } catch (err) {
      // Chave inválida (401) e cancelamento interrompem: não caem para as regras locais.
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
          input: inputBlocks.length > 1 ? inputBlocks : summaryText,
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

const QUOTA_MESSAGE =
  "Cota da sua chave Gemini esgotada (429), inclusive no modelo reserva. Aguarde alguns minutos ou confira limites e faturamento em https://aistudio.google.com/rate-limit.";

const openRouterQuotaMessage =
  "Limite do OpenRouter atingido (429). Aguarde um pouco ou escolha outro modelo nas Configurações.";

/** Mensagem clara para erro do OpenRouter: nomeia o modelo que falhou por último e o motivo, sem JSON bruto. */
export async function openRouterFailureMessage(response) {
  const model = response.headers?.get?.("x-openrouter-model") || "";
  const text = await response.text().catch(() => "");
  let detail = "";
  try {
    detail = JSON.parse(text)?.error?.message || "";
  } catch {
    /* corpo não é JSON */
  }
  const onModel = model ? ` no modelo ${model}` : "";
  const reason = detail ? `: ${detail}` : ".";
  if (response.status === 401) return "Chave do OpenRouter recusada (401). Confira a chave em Modelos e roteadores.";
  if (response.status === 429) return `Limite do OpenRouter atingido (429)${onModel}. Aguarde um pouco ou escolha outro modelo nas Configurações.`;
  if (response.status === 400) return `O OpenRouter recusou o pedido (400)${onModel}${reason}`;
  return `OpenRouter respondeu ${response.status}${onModel}${reason}`;
}

/** Monta uma fonte a partir de um groundingChunk. Retorna null se não houver URL. */
function buildSource(chunk, index) {
  const uri = chunk?.web?.uri;
  if (!uri) return null;
  const host = hostnameOf(uri);
  // O grounding devolve links de redirecionamento; o host deles não identifica a fonte.
  const domain = host === "vertexaisearch.cloud.google.com" ? "" : host;
  const title = (chunk.web?.title || "").trim() || domain || "Fonte";
  return { index, uri, title, domain };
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
 * Processa do fim para o início para que os offsets anteriores continuem válidos.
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
 * Envia mensagens multimodais para o Gemini com suporte a:
 * - Histórico conversacional, AGENTS.md e SKILL.md carregadas sob demanda (Progressive Disclosure)
 * - Telemetria de raciocínio (thought: true) e etapas do agente em tempo real
 * - Ferramentas nativas: Google Search, URL Context, Python Code Execution
 * - Loop de execução Function Calling para Gemini Docs MCP e Google Workspace MCP
 * - Governança Human-in-the-Loop para ações de escrita externa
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
  history = [],
  files = [],
  modelChoice = "Auto",
  search = false,
  research = false,
  isIncrementalEdit = false,
  decisionInsights = null,
  mcpEnabledApps = {},
  mcpConfig = {},
  agentsMd = DEFAULT_AGENTS_MD,
  enabledSkills = {},
  onAgentStep = null,
  requestToolApproval = null,
  systemInstruction = "",
  signal,
}) {
  const selected = selectGeminiTextModel(
    modelChoice,
    prompt,
    files.length > 0,
    search,
    research,
    isIncrementalEdit,
    decisionInsights
  );
  const useOpenRouter = isOpenRouterActive(getOpenRouterApiKey());
  const { thinkingLevel } = selected;
  const chatPrefs = getFunctionPrefs("chat");
  const orRouting = getOpenRouterPrefs().routing;
  const apiModel = useOpenRouter ? chatPrefs.model : selected.apiModel;
  const fallbackApiModel = useOpenRouter ? null : selected.fallbackApiModel;
  let resolvedLabel = useOpenRouter ? `OpenRouter · ${apiModel}` : selected.resolvedLabel;
  const chatStartedAt = nowMark();
  const provedor = useOpenRouter ? "OpenRouter" : "Gemini";
  logEvent({
    category: "chat",
    message: `Chat iniciado · ${provedor} · ${apiModel}`,
    details: { provedor, modelo: apiModel, reserva: useOpenRouter ? chatPrefs.fallbacks : fallbackApiModel, anexos: attachmentMeta(files), busca: search, pesquisa: research },
  });
  let reportedEffectiveModel = null;
  // Mostra no passo do agente o modelo que o OpenRouter realmente usou (pode diferir do escolhido após fallback).
  const applyEffectiveModel = (data) => {
    if (!useOpenRouter || !data?.model || data.model === reportedEffectiveModel) return;
    reportedEffectiveModel = data.model;
    resolvedLabel = `OpenRouter · ${data.model}`;
    onAgentStep?.({ type: "route", label: `Modelo utilizado: ${resolvedLabel}` });
  };

  onAgentStep?.({
    type: "route",
    label: `Modelo selecionado: ${resolvedLabel} (thinking: ${thinkingLevel})`,
  });

  const contents = history
    .slice(-10)
    .filter((item) => item.text)
    .map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.text }],
    }));

  let hasTabularOrStructuredData = false;
  const userParts = [];

  for (const f of files) {
    const desc = getFileDescriptor(f);
    if (desc.category === "csv" || desc.category === "json") {
      hasTabularOrStructuredData = true;
    }
    if (desc.category === "image" || desc.category === "pdf" || desc.category === "audio") {
      const data = await fileToBase64(f);
      userParts.push({ inlineData: { mimeType: desc.mimeType, data } });
      userParts.push({
        text: `[Arquivo ${desc.label} anexado: "${f.name}" (${formatFileSize(f.size)})]`,
      });
    } else {
      // Texto, código, planilhas e documentos Office viram texto extraído localmente.
      const extracted = await extractFileText(f).catch((err) => ({ text: "", error: err?.message }));
      if (extracted.text) {
        const body = extracted.text.slice(0, MAX_EXTRACTED_CHARS);
        const prefix =
          desc.category === "csv"
            ? `Planilha/Dados ${desc.label} ("${f.name}")`
            : desc.category === "json"
            ? `Dados estruturados JSON ("${f.name}")`
            : desc.category === "office"
            ? `Documento ${desc.label} ("${f.name}")`
            : `Arquivo ${desc.label} ("${f.name}")`;
        const truncated =
          extracted.text.length > body.length
            ? `\n[trecho truncado: ${body.length} de ${extracted.text.length} caracteres enviados]`
            : "";
        userParts.push({
          text: `${prefix}:\n\`\`\`${desc.label.toLowerCase()}\n${body}\n\`\`\`${truncated}`,
        });
        if (extracted.notice) userParts.push({ text: `[Aviso sobre "${f.name}": ${extracted.notice}]` });
      } else {
        userParts.push({
          text: `[Não foi possível ler "${f.name}": ${extracted.error || "arquivo sem texto"}]`,
        });
      }
    }
  }

  userParts.push({ text: prompt || (userParts.length === 0 ? "Olá" : "") });
  contents.push({ role: "user", parts: userParts.filter((p) => p.text !== "" || p.inlineData) });

  const detectedUrls = extractUrlsFromText(prompt);
  const activeTools = [];
  const activeBadges = [];
  const activeMcpDeclarations = [];
  const activeMcpNames = [];

  for (const srv of GOOGLE_MCP_SERVERS) {
    const isAvailable = srv.requiresGoogleLogin
      ? Boolean(mcpConfig.googleAccount?.email && mcpEnabledApps[srv.id])
      : Boolean(mcpEnabledApps[srv.id]);
    if (isAvailable) {
      activeMcpNames.push(srv.name);
      activeMcpDeclarations.push(...(GOOGLE_MCP_FUNCTION_DECLARATIONS[srv.id] || []));
    }
  }

  // Seleção sob demanda (Progressive Disclosure) da SKILL.md mais adequada
  const resolvedSkillId =
    research && enabledSkills.research_agent !== false
      ? "research_agent"
      : hasTabularOrStructuredData && enabledSkills.data_analyst !== false
      ? "data_analyst"
      : decisionInsights?.selectedSkill && enabledSkills[decisionInsights.selectedSkill] !== false
      ? decisionInsights.selectedSkill
      : /\b(gemini|ai studio|@google\/genai|decisions api|nano banana|mcp|agente|agent)\b/i.test(prompt || "") &&
        enabledSkills.gemini_dev_expert !== false
      ? "gemini_dev_expert"
      : null;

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

  // Ordem estável das ferramentas para maximizar Implicit Context Caching
  const autoWebSearch = Boolean(decisionInsights?.needsLiveWeb);
  if (activeMcpDeclarations.length > 0) {
    activeTools.push({ functionDeclarations: activeMcpDeclarations });
    activeBadges.push(`MCP (${activeMcpNames.length})`);
  }
  if (search || research || detectedUrls.length > 0 || autoWebSearch) {
    activeTools.push({ google_search: {} });
    if (autoWebSearch && !search && !research) {
      activeBadges.push("Auto Search");
    }
  }
  // URL Context e Code Execution só existem na API do Gemini.
  if (detectedUrls.length > 0 && !useOpenRouter) {
    activeTools.push({ url_context: {} });
    activeBadges.push("URL Context");
  }
  if (hasTabularOrStructuredData && !useOpenRouter) {
    activeTools.push({ code_execution: {} });
    activeBadges.push("Python Sandbox");
  }

  // Prefixo estático em parts[0] (regras editoriais + AGENTS.md) para cache hits de até 95%
  const basePrompt = systemInstruction || `${GEMINI_CONTENT_RULES}\n\n${agentsMd}`;
  // Com systemInstruction próprio (Canvas), o formato da saída continua sendo o dele.
  const researchPrompt = systemInstruction
    ? "investigue múltiplas perspectivas e sintetize evidências antes de aplicar as alterações."
    : "investigue múltiplas perspectivas, sintetize evidências e entregue um relatório estruturado, completo e claro em português do Brasil.";
  const staticSystemPrompt = research
    ? `${basePrompt}\n\nModo Deep Research ativo: ${researchPrompt}`
    : basePrompt;

  const systemParts = [{ text: staticSystemPrompt }];
  if (activeSkill) {
    systemParts.push({
      text: `Habilidade especializada ativa (${activeSkill.slug}/SKILL.md):\n${activeSkill.skillMd}`,
    });
  }
  if (activeMcpNames.length > 0) {
    systemParts.push({ text: `Data e hora atuais do usuário: ${new Date().toString()}.` });
    systemParts.push({
      text: `Servidores MCP (Model Context Protocol) ativos: ${activeMcpNames.join(
        ", "
      )}. Utilize as ferramentas MCP declaradas sempre que o pedido envolver documentação do Gemini/AI Studio ou aplicativos do Google Workspace.`,
    });
  }

  const basePayload = {
    contents,
    systemInstruction: {
      parts: withUserInstructions(systemParts),
    },
    generationConfig: {
      thinkingConfig: {
        thinkingLevel,
        includeThoughts: true,
      },
    },
    ...(activeTools.length > 0 ? { tools: activeTools } : {}),
  };

  const routeTrace = [];
  const sendWithRetry = async (payloadToSend, modelName) => {
    if (useOpenRouter) {
      return openRouterGenerate(payloadToSend, modelName, signal, {
        fallbacks: chatPrefs.fallbacks,
        routing: orRouting,
        onRoute: (label) => routeTrace.push(label),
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
            : `Gemini não respondeu em ${modelo} (${motivo}); passando para ${reserva}`,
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
  let urlContextUsed = detectedUrls.length > 0 && !useOpenRouter;
  let codeExecutionUsed = hasTabularOrStructuredData && !useOpenRouter;

  // Fallback do 400: primeiro remove só o thinkingConfig; se persistir, remove também
  // URL Context e Code Execution. O payload aceito é reutilizado no loop de ferramentas.
  // Com OpenRouter, o 400 já é tratado no próprio cliente (sem reasoning); repetir aqui refaria a cadeia inteira.
  if (!useOpenRouter && !response.ok && response.status === 400) {
    logEvent({ level: "warn", category: "chat", message: `${provedor} respondeu 400 em ${activeEndpointModel}; repetindo sem thinkingConfig`, details: { status: 400, modelo: activeEndpointModel } });
    const { thinkingConfig: _omitThinking, ...restGenConfig } = basePayload.generationConfig;
    payload = { ...basePayload, generationConfig: restGenConfig };
    response = await sendWithRetry(payload, activeEndpointModel);

    if (!response.ok && response.status === 400 && (urlContextUsed || codeExecutionUsed)) {
      const tools = activeTools.filter((t) => !t.url_context && !t.code_execution);
      payload = { ...payload, tools: tools.length > 0 ? tools : undefined };
      response = await sendWithRetry(payload, activeEndpointModel);
      urlContextUsed = false;
      codeExecutionUsed = false;
    }
  }

  if (!response.ok) {
    if (useOpenRouter) {
      const failure = new Error(await openRouterFailureMessage(response));
      failure.status = response.status;
      throw failure;
    }
    if (response.status === 429) {
      const quotaError = new Error(QUOTA_MESSAGE);
      quotaError.status = 429;
      throw quotaError;
    }
    const errText = await response.text().catch(() => "");
    const apiError = new Error(`Erro na API (${response.status}): ${errText || "Falha ao gerar resposta"}`);
    apiError.status = response.status;
    throw apiError;
  }

  let data = await response.json();
  applyEffectiveModel(data);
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
  let candidate = data?.candidates?.[0];
  let parts = candidate?.content?.parts || [];
  const executedMcpCalls = [];
  const collectedThoughts = [];
  const agentTrace = routeTrace.map((title) => ({ type: "route", title }));

  if (activeSkill) {
    agentTrace.push({
      type: "skill",
      title: `Skill carregada: ${activeSkill.name}`,
      detail: `${activeSkill.slug}/SKILL.md`,
    });
  }

  const extractThoughtsFromParts = (partList) => {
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

  for (let hop = 0; hop < 4; hop++) {
    const fnCallParts = parts.filter((p) => p.functionCall);
    if (fnCallParts.length === 0) break;

    contents.push({ role: "model", parts });
    const responseParts = [];
    for (const part of fnCallParts) {
      const fc = part.functionCall;
      const isWriteAction = MCP_WRITE_TOOL_NAMES.has(fc.name);

      onAgentStep?.({
        type: "tool",
        label: `Executando ferramenta MCP: ${fc.name}()`,
      });

      let toolResult;
      if (isWriteAction && !mcpConfig.autoApproveWrites && typeof requestToolApproval === "function") {
        const approved = await requestToolApproval({
          toolName: fc.name,
          args: fc.args || {},
        });
        if (!approved) {
          toolResult = {
            app: "Governança MCP (Human-in-the-Loop)",
            status: "rejected_by_user",
            message: "O usuário optou por não executar esta ação externa agora.",
          };
          agentTrace.push({
            type: "governance",
            title: `Ação bloqueada pelo usuário: ${fc.name}`,
            detail: JSON.stringify(fc.args || {}),
          });
        } else {
          toolResult = await executeGoogleMcpToolCall(fc, mcpConfig);
          agentTrace.push({
            type: "tool",
            title:
              toolResult?.status === "error" || toolResult?.status === "not_connected"
                ? `Ação aprovada, mas não executada: ${fc.name}`
                : `Ação aprovada e executada: ${fc.name}`,
            detail: JSON.stringify(fc.args || {}),
          });
        }
      } else {
        toolResult = await executeGoogleMcpToolCall(fc, mcpConfig);
        agentTrace.push({
          type: "tool",
          title: `Ferramenta MCP: ${fc.name}`,
          detail: JSON.stringify(fc.args || {}),
        });
      }

      executedMcpCalls.push({ name: fc.name, args: fc.args || {}, result: toolResult });
      responseParts.push({
        functionResponse: { name: fc.name, response: { result: toolResult } },
      });
    }
    contents.push({ role: "user", parts: responseParts });

    const followUpRes = await sendWithRetry({ ...payload, contents }, activeEndpointModel);
    if (!followUpRes.ok) break;
    data = await followUpRes.json();
    applyEffectiveModel(data);
    candidate = data?.candidates?.[0];
    parts = candidate?.content?.parts || [];
    extractThoughtsFromParts(parts);
  }

  const rawText = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("");

  // Fontes da busca (Google Search grounding). O índice de cada fonte é o mesmo
  // usado nas citações [n] do texto, por isso ele é guardado junto com a fonte.
  const groundingMetadata = candidate?.groundingMetadata;
  const chunks = groundingMetadata?.groundingChunks || [];
  const sources = chunks.map((c, idx) => buildSource(c, idx + 1)).filter(Boolean);
  // Só cita índices que viraram fonte, para não haver [n] sem link na lista.
  const supports = (groundingMetadata?.groundingSupports || []).map((s) => ({
    ...s,
    groundingChunkIndices: s.groundingChunkIndices?.filter((i) => chunks[i]?.web?.uri),
  }));

  // Citações [n] no texto, a partir de groundingSupports (offsets em bytes UTF-8).
  const text = addCitationMarkers(rawText, supports).trim();

  return {
    text: text || "Não foi possível gerar uma resposta no momento.",
    resolvedLabel: [
      resolvedLabel,
      activeEndpointModel !== apiModel ? `reserva ${activeEndpointModel}` : "",
      activeBadges
        .filter((b) => (urlContextUsed || b !== "URL Context") && (codeExecutionUsed || b !== "Python Sandbox"))
        .join(" + "),
    ]
      .filter(Boolean)
      .join(" · "),
    sources,
    hasUrlContext: urlContextUsed,
    hasCodeExecution: codeExecutionUsed,
    mcpCalls: executedMcpCalls,
    thoughts: collectedThoughts.join("\n\n"),
    agentTrace,
    activeSkill,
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
      parts: withUserInstructions([
        {
          text: "Você é um editor sênior. Aplique a transformação solicitada preservando a clareza e retorne estritamente no schema JSON definido.",
        },
      ]),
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
    // O Canvas pede JSON: fallbacks sem saída estruturada são removidos antes do envio.
    const chatCatalog = await fetchCatalog("chat", { signal }).catch(() => []);
    response = await openRouterGenerate(payload, canvasPrefs.model, signal, {
      fallbacks: keepCatalogCandidates(chatCatalog, canvasPrefs.fallbacks, supportsStructured),
      routing: getOpenRouterPrefs().routing,
      onAgentStep: (step) => {
        if (/compatibilidade não confirmada/i.test(step?.label || "")) compatibilityWarning = step.label;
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
            : `Canvas: Gemini não respondeu em ${modelo} (${motivo}); passando para ${reserva}`,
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
 * Sintetiza texto em áudio falado utilizando o modelo Gemini TTS
 * (gemini-3.8-flash-tts com fallback automático para 3.8-flash-lite-tts e 2.5-flash-preview-tts)
 * e retorna uma Object URL pronta para reprodução no navegador.
 */
export async function callGeminiTTSAPI({ text, voiceName = "Aoede", signal }) {
  const cleanText = String(text || "").replace(/[#*`>_~]/g, "").trim().slice(0, 3500);
  if (!cleanText) throw new Error("Não há texto disponível para leitura.");

  // OpenRouter só assume a voz quando a função tem um modelo escolhido; sem isso, segue no Gemini.
  const speech = getFunctionPrefs("speech");
  if (isOpenRouterActive(getOpenRouterApiKey()) && speech.model) {
    // Voz pelo OpenRouter: a voz só é enviada se escolhida; formato vem do modelo/preferência.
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
        throw new Error("Nenhum modelo de voz escolhido aceita esta voz ou formato. Ajuste em Configurações > OpenRouter > Voz.");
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

/** Espera antes de repetir; cancela junto com o sinal de aborto. */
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

/** Lança o erro da imagem: cota (429) vira GeminiQuotaError; o resto sai sem JSON bruto. */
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
  signal,
}) {
  const imagePrefs = getFunctionPrefs("image");
  if (isOpenRouterActive(getOpenRouterApiKey()) && imagePrefs.model) {
    return generateImageWithOpenRouter({ prompt, files, previousImageBase64, previousImageMimeType, signal });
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

  parts.push({
    text: prompt || "Crie uma imagem minimalista de estética limpa e editorial.",
  });

  const payload = {
    contents: [{ role: "user", parts }],
    generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
  };

  const modelMeta = NANO_BANANA_MODELS.find((m) => m.id === imageModel) || NANO_BANANA_MODELS[0];
  const postImage = (modelId) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`, {
      method: "POST",
      headers: geminiHeaders(),
      body: JSON.stringify(payload),
      signal,
    });

  // 503 (alta demanda) repete o mesmo modelo com espera crescente. Nunca repete 429.
  const postWithBusyRetry = async (modelId) => {
    for (let attempt = 0; ; attempt++) {
      const res = await postImage(modelId);
      if (res.status !== 503 || attempt >= BUSY_RETRY_DELAYS_MS.length) return res;
      await waitForRetry(BUSY_RETRY_DELAYS_MS[attempt], signal);
    }
  };

  let response = await postWithBusyRetry(modelMeta.id);
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    const quota = analyzeGeminiQuotaError(response.status, errText, modelMeta.id);
    const hasFallback = Boolean(modelMeta.fallbackId) && modelMeta.fallbackId !== modelMeta.id;
    // Cota zero no plano: o reserva também não tem, então não repete.
    if (!shouldTryFallbackModel({ quota, hasFallback })) throwNanoBananaError(response.status, errText, modelMeta.id);

    response = await postWithBusyRetry(modelMeta.fallbackId);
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

  const modelName = modelMeta.name || "Nano Banana 3";

  return {
    imageUrl,
    rawBase64,
    mimeType,
    caption: caption.trim() || `Imagem gerada com ${modelName}.`,
    modelName,
  };
}


/**
 * Imagem pelo OpenRouter. Edição (com referências) exige um modelo que declare suporte a referências.
 * Tenta o principal e depois os fallbacks escolhidos, mas nunca passa por cima de autenticação,
 * crédito ou privacidade: esses erros aparecem com a mensagem real.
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
  // Mesma regra do Gemini: com anexos, a imagem anterior do chat não entra nas referências.
  if (!files.length && previousImageBase64) references.push(`data:${previousImageMimeType};base64,${previousImageBase64}`);

  // Só a edição precisa do catálogo de imagens; sem ele, openRouterImage recusa as referências.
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
