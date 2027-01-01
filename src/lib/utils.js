
import { OFFICE_FORMATS } from "./fileFormats.js";
import { t } from "../i18n/index.js";
import { versionsForStorage } from "./canvasVersions.js";
import { ROUTING_THRESHOLDS } from "./decisionAnswers.js";



// 4. UTILITÁRIOS (FORMATAÇÃO, ARQUIVOS, ROTEAMENTO E ÁUDIO)
// ============================================================================

/** Combina classes CSS condicionalmente */
export function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}

/** Formats file sizes in bytes as readable KB/MB */
export function formatFileSize(bytes = 0) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Classifies an attached file by multimodal category and badge style */
export function getFileDescriptor(file) {
  const name = (file?.name || "").toLowerCase();
  const type = (file?.type || "").toLowerCase();

  if (type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg)$/.test(name)) {
    return {
      category: "image",
      label: "IMG",
      mimeType: type || "image/png",
      badgeBg: "border-purple-200 bg-purple-50 text-purple-700",
    };
  }
  if (type === "application/pdf" || name.endsWith(".pdf")) {
    return {
      category: "pdf",
      label: "PDF",
      mimeType: "application/pdf",
      badgeBg: "border-red-200 bg-red-50 text-red-700",
    };
  }
  if (type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|webm)$/.test(name)) {
    return {
      category: "audio",
      label: "AUDIO",
      mimeType: type || "audio/mpeg",
      badgeBg: "border-amber-200 bg-amber-50 text-amber-700",
    };
  }
  if (name.endsWith(".csv") || name.endsWith(".tsv") || type === "text/csv") {
    return {
      category: "csv",
      label: "CSV",
      mimeType: "text/csv",
      badgeBg: "border-emerald-200 bg-emerald-50 text-emerald-700",
    };
  }
  if (name.endsWith(".json") || type === "application/json") {
    return {
      category: "json",
      label: "JSON",
      mimeType: "application/json",
      badgeBg: "border-blue-200 bg-blue-50 text-blue-700",
    };
  }
  const ext = name.split(".").pop();
  if (OFFICE_FORMATS[ext]) {
    return {
      category: "office",
      label: OFFICE_FORMATS[ext].label,
      mimeType: OFFICE_FORMATS[ext].mimeType,
      badgeBg: "border-sky-200 bg-sky-50 text-sky-700",
    };
  }
  return {
    category: "text",
    label: (name.split(".").pop() || "TXT").toUpperCase().slice(0, 4),
    mimeType: type || "text/plain",
    badgeBg: "border-neutral-200 bg-white text-neutral-700",
  };
}

/**
 * Roteador inteligente de modelos de texto (Choosing a Model + Decisions API):
 * - Uses the calibrated complexity score (0..3) from Decisions when available.
 * - Ajusta thinkingLevel (LOW, MEDIUM, HIGH, XHIGH) conforme complexidade, perfil e Research.
 * - Applies Model Pairing to incremental Canvas edits to reduce latency and cost.
 * - Keeps fallbackApiModel ("gemini-3-flash-preview") for environments with a restricted key.
 */
export function selectGeminiTextModel(
  choice,
  prompt,
  hasFiles,
  search,
  research,
  isIncrementalEdit = false,
  decisionInsights = null
) {
  if (choice === "Lite") {
    return {
      apiModel: "gemini-3.5-flash-lite",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Lite · Flash-Lite",
      thinkingLevel: research ? "HIGH" : "LOW",
    };
  }
  if (choice === "Flash") {
    return {
      apiModel: "gemini-4-hydrogen",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Flash · Hydrogen",
      thinkingLevel: research ? "XHIGH" : "MEDIUM",
    };
  }
  if (choice === "Pro") {
    return {
      apiModel: "gemini-4-neon",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Pro · Neon",
      thinkingLevel: research ? "XHIGH" : "HIGH",
    };
  }
  if (choice === "Deep") {
    return {
      apiModel: "gemini-4-carbon",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Deep · Carbon",
      thinkingLevel: "XHIGH",
    };
  }

  // Model Pairing: incremental Canvas edits use a fast model with thinkingLevel LOW
  if (isIncrementalEdit && !research && !hasFiles) {
    return {
      apiModel: "gemini-4-hydrogen",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: t("model.autoFast"),
      thinkingLevel: "LOW",
    };
  }

  if (research) {
    return {
      apiModel: "gemini-4-carbon",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Auto · Carbon Research",
      thinkingLevel: "XHIGH",
    };
  }

  // Roteamento calibrado via Decisions API
  if (decisionInsights?.complexityScore !== undefined && decisionInsights.complexityConfidence >= ROUTING_THRESHOLDS.complexity) {
    const normalized = decisionInsights.complexityScore / 3;
    if (normalized >= 0.82) {
      return {
        apiModel: "gemini-4-carbon",
        fallbackApiModel: "gemini-3-flash-preview",
        resolvedLabel: "Auto · Carbon (Decisions)",
        thinkingLevel: "XHIGH",
      };
    }
    if (normalized >= 0.52) {
      return {
        apiModel: "gemini-4-neon",
        fallbackApiModel: "gemini-3-flash-preview",
        resolvedLabel: "Auto · Neon (Decisions)",
        thinkingLevel: "HIGH",
      };
    }
    if (normalized <= 0.22 && !hasFiles && !search) {
      return {
        apiModel: "gemini-3.5-flash-lite",
        fallbackApiModel: "gemini-3-flash-preview",
        resolvedLabel: "Auto · Lite (Decisions)",
        thinkingLevel: "LOW",
      };
    }
    return {
      apiModel: "gemini-4-hydrogen",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Auto · Hydrogen (Decisions)",
      thinkingLevel: "MEDIUM",
    };
  }

  const clean = (prompt || "").trim().toLowerCase();
  const wordCount = clean ? clean.split(/\s+/).length : 0;

  const isComplex =
    wordCount >= 32 ||
    /\b(analise|análise|relatório|relatorio|estratégia|estrategia|arquitetura|código|codigo|algoritmo|comparativo|profundo|detalhado|tese|ensaio|jurídico|juridico|financeiro|plano)\b/i.test(
      clean
    );

  if (isComplex) {
    return {
      apiModel: "gemini-4-neon",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Auto · Neon",
      thinkingLevel: "HIGH",
    };
  }

  const isSimple =
    !hasFiles &&
    !search &&
    wordCount > 0 &&
    wordCount <= 9 &&
    !/\b(crie|escreva|poema|artigo|redação|redacao|documento|explique|como|por que)\b/i.test(clean);

  if (isSimple) {
    return {
      apiModel: "gemini-3.5-flash-lite",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Auto · Lite",
      thinkingLevel: "LOW",
    };
  }

  return {
    apiModel: "gemini-4-hydrogen",
    fallbackApiModel: "gemini-3-flash-preview",
    resolvedLabel: "Auto · Hydrogen",
    thinkingLevel: "MEDIUM",
  };
}

/** Converts a browser File object to a plain Base64 string (without the data: header) */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.includes(",") ? result.split(",")[1] : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Heuristic that decides whether a response has the structure or length
 * suitable to suggest opening it in the Canvas document editor.
 */
export function isDocumentWorthy(userPrompt, replyText, options = {}) {
  if (options.research || options.imageMode) return true;
  const combined = `${userPrompt || ""} ${replyText || ""}`;
  const hasExplicitDocIntent =
    /\b(escreva|redija|crie|elabore|edite|revise|documento|artigo|poema|poesia|conto|crônica|cronica|ensaio|relatório|relatorio|análise|analise|resumo|plano|roteiro|carta|e-mail|email|manifesto|texto)\b/i.test(
      userPrompt || ""
    );
  const hasStructure =
    (replyText || "").includes("\n#") ||
    (replyText || "").split("\n\n").length >= 3 ||
    (replyText || "").length >= 520;

  return (hasExplicitDocIntent && (replyText || "").length >= 160) || (hasStructure && combined.length >= 550);
}

/** Extrai automaticamente um título limpo a partir do primeiro heading Markdown ou do prompt */
export function extractDocumentTitle(prompt, content) {
  const headingMatch = String(content || "").match(/^#{1,3}\s+(.+)$/m);
  if (headingMatch?.[1]) {
    return headingMatch[1].replace(/[*_#]/g, "").trim().slice(0, 64);
  }
  const cleanPrompt = String(prompt || "").trim();
  if (cleanPrompt) {
    return cleanPrompt.charAt(0).toUpperCase() + cleanPrompt.slice(1, 56);
  }
  return t("doc.untitled");
}

/** Creates the default initial structure of a new conversation and its Canvas state */
export function createEmptyChat(id = `chat-${Date.now()}`, title = "Nova conversa") {
  return {
    id,
    title,
    archived: false,
    updatedAt: Date.now(),
    messages: [],
    canvasMessages: [],
    canvasData: {
      title: "",
      content: "",
      mode: "text",
      isResearchArtifact: false,
      sources: [],
    },
  };
}

/**
 * Removes heavy Base64 blobs/images before saving the history to localStorage,
 * evitando estourar o limite de armazenamento do navegador.
 */
export function sanitizeChatsForStorage(chats) {
  return chats.map((chat) => ({
    ...chat,
    messages: (chat.messages || []).map((m) => ({
      id: m.id,
      // Background task of this answer (see useChatAgent).
      agentTask: m.agentTask,
      role: m.role,
      text: m.text,
      timestamp: m.timestamp,
      modelUsed: m.modelUsed,
      isDocument: m.isDocument,
      canvasTitle: m.canvasTitle,
      sources: m.sources,
      // Which citations the sources back (see citationCheck.js).
      citationChecks: m.citationChecks,
      // Attached documents of this answer: follow-up questions and "open page" need them after a reload.
      documentKey: m.documentKey,
      pdfPages: m.pdfPages,
      options: m.options,
      workbookChoice: m.workbookChoice,
      attachments: m.attachments,
      editedAt: m.editedAt,
      dismissedCanvasPrompt: m.dismissedCanvasPrompt,
      isResearchArtifact: m.isResearchArtifact,
      // Keeps "no chart" on a reply after a reload (see chartIntent.js).
      chartAllowed: m.chartAllowed,
      researchPlan: m.researchPlan,
      researchDocKey: m.researchDocKey,
      researchQuestion: m.researchQuestion,
      agentSteps: m.agentSteps,
    })),
    canvasMessages: (chat.canvasMessages || []).map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      timestamp: m.timestamp,
      modelUsed: m.modelUsed,
      options: m.options,
    })),
    canvasData: chat.canvasData
      ? {
          title: chat.canvasData.title || "",
          content: chat.canvasData.content || "",
          mode: chat.canvasData.mode === "image" ? "text" : chat.canvasData.mode || "text",
          isResearchArtifact: Boolean(chat.canvasData.isResearchArtifact),
          sources: chat.canvasData.sources || [],
          ocrSources: chat.canvasData.ocrSources || [],
          ocrPages: chat.canvasData.ocrPages || [],
          // Key of the attached documents, for the page viewer and the "open in Canvas" button.
          documentKey: chat.canvasData.documentKey || null,
          pdfPages: Boolean(chat.canvasData.pdfPages),
          workbookId: chat.canvasData.workbookId || null,
          workbookName: chat.canvasData.workbookName || "",
          workbookReadOnly: Boolean(chat.canvasData.workbookReadOnly),
          // Saved versions only; they are created explicitly by "Salvar nova versão".
          versions: versionsForStorage(chat.canvasData.versions),
        }
      : { title: "", content: "", mode: "text", isResearchArtifact: false, sources: [], workbookId: null, workbookName: "" },
  }));
}

/** Extracts unique HTTP/HTTPS URLs in the text to enable the URL Context tool */
export function extractUrlsFromText(text) {
  const matches = String(text || "").match(/https?:\/\/[^\s)>"']+/gi);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Converte áudio PCM16 mono retornado pela API Gemini TTS em um Blob WAV
 * valid, with a RIFF header, playable natively via HTML5 Audio.
 */
export function pcm16ToWavBlob(base64Pcm, sampleRate = 24000) {
  const binaryString = atob(base64Pcm);
  const byteLength = binaryString.length;
  const pcmBytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    pcmBytes[i] = binaryString.charCodeAt(i);
  }

  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const wavHeader = new ArrayBuffer(44);
  const view = new DataView(wavHeader);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, "data");
  view.setUint32(40, pcmBytes.byteLength, true);

  return new Blob([wavHeader, pcmBytes], { type: "audio/wav" });
}

/**
 * Extrai e normaliza todas as tabelas Markdown presentes em um texto,
 * retornando cabeçalhos, linhas estruturadas, Markdown original e CSV pronto.
 */
export function parseMarkdownTableLines(lines = []) {
  const parseRow = (row) => {
    const source = String(row || "").trim();
    let text = source.startsWith("|") ? source.slice(1) : source;
    if (text.endsWith("|") && text[text.length - 2] !== "\\") {
      text = text.slice(0, -1);
    }
    const cells = [];
    let current = "";
    for (let i = 0; i < text.length; i += 1) {
      if (text[i] === "\\" && text[i + 1] === "|") {
        current += "|";
        i += 1;
      } else if (text[i] === "|") {
        cells.push(current.trim());
        current = "";
      } else {
        current += text[i];
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = parseRow(lines[0]);
  const alignments = parseRow(lines[1]).map((cell) => {
    const starts = cell.startsWith(":");
    const ends = cell.endsWith(":");
    if (starts && ends) return "center";
    if (ends) return "right";
    return "left";
  });

  const rows = lines.slice(2).map((line) => {
    const parsed = parseRow(line);
    return headers.map((_, idx) => parsed[idx] ?? "");
  });

  return { headers, alignments, rows };
}

export function stripInlineMarkdown(value = "") {
  return String(value || "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .trim();
}

export function tableToCsv(headers = [], rows = []) {
  const escapeCell = (val) => {
    const clean = stripInlineMarkdown(val);
    const safe = /^[=+\-@\t\r]/.test(clean) ? `'${clean}` : clean;
    return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const headerLine = headers.map(escapeCell).join(",");
  const bodyLines = rows.map((r) => headers.map((_, i) => escapeCell(r[i] ?? "")).join(","));
  return [headerLine, ...bodyLines].join("\n");
}

export function tableToMarkdown(headers = [], rows = [], alignments = []) {
  const cleanCell = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ").trim();
  const sep = headers.map((_, i) => {
    const align = alignments[i] || "left";
    if (align === "center") return ":---:";
    if (align === "right") return "---:";
    return "---";
  });
  const headStr = `| ${headers.map(cleanCell).join(" | ")} |`;
  const sepStr = `| ${sep.join(" | ")} |`;
  const rowStrs = rows.map((r) => `| ${headers.map((_, i) => cleanCell(r[i])).join(" | ")} |`);
  return [headStr, sepStr, ...rowStrs].join("\n");
}

export function extractMarkdownTables(text = "") {
  const raw = String(text || "");
  const withoutCodeBlocks = raw.replace(/```[\s\S]*?```/g, "");
  const lines = withoutCodeBlocks.split("\n");
  const tables = [];

  let i = 0;
  while (i < lines.length - 1) {
    if (
      lines[i].includes("|") &&
      /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[i + 1].trim())
    ) {
      const blockLines = [lines[i], lines[i + 1]];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes("|") && !/^[-*_]{3,}$/.test(lines[j].trim())) {
        blockLines.push(lines[j]);
        j += 1;
      }
      const parsed = parseMarkdownTableLines(blockLines);
      if (parsed.headers.length > 0) {
        tables.push({
          index: tables.length + 1,
          ...parsed,
          markdown: tableToMarkdown(parsed.headers, parsed.rows, parsed.alignments),
          csv: tableToCsv(parsed.headers, parsed.rows),
        });
      }
      i = j;
    } else {
      i += 1;
    }
  }

  return tables;
}

export function parseSortableNumber(val = "") {
  const clean = stripInlineMarkdown(val)
    .replace(/[R$€£¥\s%]/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(",", ".");
  if (!clean || !/^-?\d+(\.\d+)?$/.test(clean)) return null;
  const num = Number(clean);
  return Number.isFinite(num) ? num : null;
}

// Greetings, thanks and short acknowledgements in Portuguese, English and Spanish: there is nothing to route.
const SMALL_TALK =
  /^(?:(?:oi|olá|ola|opa|e a[ií]|bom dia|boa tarde|boa noite|tudo (?:bem|bom|certo)|como vai|(?:muito )?obrigad[oa]|valeu|vlw|sim|não|ok|okay|blz|beleza|certo|entendi|perfeito|ótimo|legal|pode|tchau|até (?:mais|logo)|hi|hey|hello|there|good (?:morning|afternoon|evening|night)|how are you|thanks(?: a lot)?|thank you|thx|yes|no|great|cool|nice|got it|bye|hola|buenos d[ií]as|buenas(?: tardes| noches)?|qu[eé] tal|c[oó]mo est[aá]s|(?:muchas )?gracias|s[ií]|vale|genial|perfecto|adi[oó]s)(?=[\s,.!?¿¡…]|$)[\s,.!?¿¡…]*)+$/iu;

/**
 * Decides whether to call the Decisions API: every request, in any language, except small talk.
 * Attachments always count.
 */
export function needsRouting(prompt = "", files = []) {
  if (files.length > 0) return true;
  const text = String(prompt || "").replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").replace(/^[\s¿¡]+/, "").trim();
  return /[\p{L}\p{N}]/u.test(text) && !SMALL_TALK.test(text);
}
