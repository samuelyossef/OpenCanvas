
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
import { OFFICE_FORMATS } from "./fileFormats.js";



// 4. UTILITÁRIOS (FORMATAÇÃO, ARQUIVOS, ROTEAMENTO E ÁUDIO)
// ============================================================================

/** Combina classes CSS condicionalmente */
export function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}

/** Formata o tamanho de arquivos em bytes para KB/MB legíveis */
export function formatFileSize(bytes = 0) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Classifica um arquivo anexado por categoria multimodal e estilo de badge */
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
 * - Utiliza a pontuação calibrada de complexidade (0..3) do gemini-decision-1 quando disponível.
 * - Ajusta thinkingLevel (LOW, MEDIUM, HIGH, XHIGH) conforme complexidade, perfil e Research.
 * - Aplica Model Pairing em edições incrementais do Canvas para reduzir latência e custo.
 * - Mantém fallbackApiModel ("gemini-3-flash-preview") para ambientes com chave restrita.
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

  // Model Pairing: edições incrementais no Canvas usam modelo rápido com thinkingLevel LOW
  if (isIncrementalEdit && !research && !hasFiles) {
    return {
      apiModel: "gemini-4-hydrogen",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Auto · Pairing Rápido",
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

  // Roteamento calibrado via Decisions API (gemini-decision-1, 0 tokens de saída)
  if (decisionInsights?.complexityScore !== undefined && decisionInsights.complexityConfidence >= 0.65) {
    const normalized = decisionInsights.complexityScore / 3;
    if (normalized >= 0.82) {
      return {
        apiModel: "gemini-4-carbon",
        fallbackApiModel: "gemini-3-flash-preview",
        resolvedLabel: "Auto · Carbon (Decision 1)",
        thinkingLevel: "XHIGH",
      };
    }
    if (normalized >= 0.52) {
      return {
        apiModel: "gemini-4-neon",
        fallbackApiModel: "gemini-3-flash-preview",
        resolvedLabel: "Auto · Neon (Decision 1)",
        thinkingLevel: "HIGH",
      };
    }
    if (normalized <= 0.22 && !hasFiles && !search) {
      return {
        apiModel: "gemini-3.5-flash-lite",
        fallbackApiModel: "gemini-3-flash-preview",
        resolvedLabel: "Auto · Lite (Decision 1)",
        thinkingLevel: "LOW",
      };
    }
    return {
      apiModel: "gemini-4-hydrogen",
      fallbackApiModel: "gemini-3-flash-preview",
      resolvedLabel: "Auto · Hydrogen (Decision 1)",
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

/** Converte um objeto File do navegador para string Base64 pura (sem cabeçalho data:) */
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
 * Heurística que determina se uma resposta possui estrutura ou extensão
 * adequada para sugerir abertura no editor documental Canvas.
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
  return "Documento sem título";
}

/** Cria a estrutura inicial padrão de uma nova conversa e seu estado de Canvas */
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
 * Remove blobs/imagens pesadas em Base64 antes de salvar o histórico no localStorage,
 * evitando estourar o limite de armazenamento do navegador.
 */
export function sanitizeChatsForStorage(chats) {
  return chats.map((chat) => ({
    ...chat,
    messages: (chat.messages || []).map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      timestamp: m.timestamp,
      modelUsed: m.modelUsed,
      isDocument: m.isDocument,
      canvasTitle: m.canvasTitle,
      sources: m.sources,
      options: m.options,
      workbookChoice: m.workbookChoice,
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
          workbookId: chat.canvasData.workbookId || null,
          workbookName: chat.canvasData.workbookName || "",
          workbookReadOnly: Boolean(chat.canvasData.workbookReadOnly),
        }
      : { title: "", content: "", mode: "text", isResearchArtifact: false, sources: [], workbookId: null, workbookName: "" },
  }));
}

/** Extrai URLs HTTP/HTTPS únicas presentes no texto para ativar a ferramenta URL Context */
export function extractUrlsFromText(text) {
  const matches = String(text || "").match(/https?:\/\/[^\s)>"']+/gi);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Converte áudio PCM16 mono retornado pela API Gemini TTS em um Blob WAV
 * válido com cabeçalho RIFF reproduzível nativamente via HTML5 Audio.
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

/**
 * Decide se vale chamar a Decisions API. Ela só deve rodar para tarefas
 * (documentos, tabelas, pesquisa, código, workspace, imagem, anexos).
 * Conversa simples, saudações e perguntas curtas vão direto ao roteamento padrão.
 */
const TASK_PATTERN =
  /\b(escreva|escreve|resuma|resume|crie|cria|gere|gera|desenhe|ilustre|compare|comparar|planeje|planejar|analise|analisar|tabela|planilha|csv|código|codigo|programe|script|função|funcao|e-?mail|rascunhe|rascunho|traduza|pesquise|pesquisar|busque|documento|canvas|agenda|calend[aá]rio|drive|gmail|docs|sheets|imagem|reescreva|revise|corrija|edite|passo a passo|etapas|lista|roteiro)\b/i;

export function isTaskRequest(prompt = "", files = []) {
  const text = String(prompt || "").trim();
  if (files.length > 0) return true;
  if (!text) return false;
  if (text.length > 220) return true;
  return TASK_PATTERN.test(text);
}
