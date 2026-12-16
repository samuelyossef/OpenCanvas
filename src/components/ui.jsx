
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

import { cn, parseMarkdownTableLines, parseSortableNumber, stripInlineMarkdown, tableToCsv, tableToMarkdown } from "../lib/utils";
import { DataChartBlockView } from "./DataElements.jsx";
import { parseChartFence } from "../lib/dataParsers.js";
import { DataTableBlockView as ChatDataTableBlockView } from "./DataElements.jsx";

// 6. COMPONENTES DE UI (FORMATADOR, COMPOSER, MENSAGENS, CANVAS E PÁGINAS)
// ============================================================================

/** Indicador visual animado de ondas sonoras exibido durante a captura de voz */
export const VoiceBars = memo(function VoiceBars() {
  const bars = [0.5, 0.9, 0.6, 1, 0.7, 0.45, 0.85, 0.55];
  return (
    <motion.span
      aria-hidden
      className="flex h-6 items-center gap-[3px]"
      initial={{ opacity: 0, x: 6 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 6 }}
    >
      {bars.map((h, i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full bg-[#111]"
          style={{ height: 18 }}
          animate={{ scaleY: [0.25, h, 0.3, h * 0.75, 0.25] }}
          transition={{
            duration: 0.85 + (i % 4) * 0.14,
            repeat: Infinity,
            ease: "easeInOut",
            delay: i * 0.05,
          }}
        />
      ))}
    </motion.span>
  );
});

/** Renderiza formatação inline em Markdown (**negrito**, *itálico*, `código` e [links](url)) */
export const InlineFormattedText = memo(function InlineFormattedText({ text }) {
  const tokens = useMemo(() => {
    const raw = String(text || "");
    const parts = [];
    const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(raw)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: "text", value: raw.slice(lastIndex, match.index) });
      }
      const token = match[0];
      if (token.startsWith("**")) parts.push({ type: "bold", value: token.slice(2, -2) });
      else if (token.startsWith("`")) parts.push({ type: "code", value: token.slice(1, -1) });
      else if (token.startsWith("*")) parts.push({ type: "italic", value: token.slice(1, -1) });
      else if (match[2] && match[3]) parts.push({ type: "link", label: match[2], href: match[3] });
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < raw.length) parts.push({ type: "text", value: raw.slice(lastIndex) });
    return parts;
  }, [text]);

  return (
    <>
      {tokens.map((t, idx) => {
        if (t.type === "bold") return <strong key={idx} className="font-semibold text-neutral-900">{t.value}</strong>;
        if (t.type === "italic") return <em key={idx} className="italic text-neutral-700">{t.value}</em>;
        if (t.type === "code") {
          return (
            <code
              key={idx}
              className="rounded-md border border-neutral-200/80 bg-neutral-100 px-1.5 py-0.5 font-mono text-[13px] text-neutral-800"
            >
              {t.value}
            </code>
          );
        }
        if (t.type === "link") {
          return (
            <a
              key={idx}
              href={t.href}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-neutral-900 underline decoration-neutral-300 underline-offset-4 transition-colors hover:decoration-neutral-900"
            >
              {t.label}
            </a>
          );
        }
        return <React.Fragment key={idx}>{t.value}</React.Fragment>;
      })}
    </>
  );
});

/** Bloco de código com cabeçalho da linguagem e botão de cópia rápida */
export const CodeBlockView = memo(function CodeBlockView({ language, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-2 overflow-hidden rounded-2xl border border-neutral-200/90 bg-neutral-950 text-neutral-100 shadow-xs">
      <div className="flex items-center justify-between border-b border-neutral-800 bg-neutral-900/90 px-3.5 py-2 text-[11px] text-neutral-400">
        <span className="font-mono uppercase tracking-wider">{language || "código"}</span>
        <button
          type="button"
          onClick={handleCopyCode}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="size-3 text-emerald-400" />
              <span className="text-emerald-400">Copiado</span>
            </>
          ) : (
            <>
              <Copy className="size-3" />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-neutral-100">
        <code>{code}</code>
      </pre>
    </div>
  );
});

/**
 * Visualizador interativo de tabelas extraídas em Markdown:
 * - Filtro/busca instantânea por palavra-chave
 * - Ordenação por coluna (numérica ou textual, crescente/decrescente)
 * - Copiar CSV, copiar Markdown, baixar .csv e expandir em modal
 */
export const DataTableBlockView = memo(function DataTableBlockView({ headers = [], rows = [], alignments = [] }) {
  const [query, setQuery] = useState("");
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState("asc");
  const [copiedMode, setCopiedMode] = useState(null);
  const [expanded, setExpanded] = useState(false);

  const handleSort = (colIdx) => {
    if (sortCol === colIdx) {
      if (sortDir === "asc") setSortDir("desc");
      else {
        setSortCol(null);
        setSortDir("asc");
      }
    } else {
      setSortCol(colIdx);
      setSortDir("asc");
    }
  };

  const processedRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = !q
      ? rows
      : rows.filter((r) =>
          r.some((cell) => stripInlineMarkdown(cell).toLowerCase().includes(q))
        );

    if (sortCol === null) return filtered;

    return [...filtered].sort((a, b) => {
      const rawA = stripInlineMarkdown(a[sortCol] ?? "");
      const rawB = stripInlineMarkdown(b[sortCol] ?? "");
      const numA = parseSortableNumber(rawA);
      const numB = parseSortableNumber(rawB);

      let cmp = 0;
      if (numA !== null && numB !== null) {
        cmp = numA - numB;
      } else {
        cmp = rawA.localeCompare(rawB, "pt-BR", { sensitivity: "base" });
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, query, sortCol, sortDir]);

  const handleCopy = (mode) => {
    const content =
      mode === "csv"
        ? tableToCsv(headers, processedRows)
        : tableToMarkdown(headers, processedRows, alignments);
    navigator.clipboard?.writeText(content);
    setCopiedMode(mode);
    window.setTimeout(() => setCopiedMode(null), 1800);
  };

  const handleDownloadCsv = () => {
    const csvContent = tableToCsv(headers, processedRows);
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tabela-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderTableSurface = (isModal = false) => (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-2xs",
        isModal ? "flex max-h-[82dvh] w-full max-w-5xl flex-col shadow-2xl" : "my-2"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 bg-neutral-50/90 px-3.5 py-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-medium text-neutral-700 ring-1 ring-neutral-200/80">
            <Table2 className="size-3 text-neutral-500" />
            <span>
              {processedRows.length === rows.length
                ? `${rows.length} ${rows.length === 1 ? "linha" : "linhas"}`
                : `${processedRows.length} de ${rows.length} linhas`}
            </span>
          </span>

          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2 size-3 text-neutral-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrar dados…"
              aria-label="Filtrar linhas da tabela"
              className="h-6 w-32 rounded-full border border-neutral-200/80 bg-white pr-5 pl-6 text-[11px] text-neutral-800 placeholder-neutral-400 outline-none transition-all focus:w-44 focus:border-neutral-400 sm:w-36"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Limpar filtro da tabela"
                className="absolute right-1.5 grid size-4 cursor-pointer place-items-center rounded-full text-neutral-400 hover:text-neutral-800"
              >
                <X className="size-2.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {sortCol !== null && (
            <button
              type="button"
              onClick={() => {
                setSortCol(null);
                setSortDir("asc");
              }}
              className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900"
            >
              Reset ordem
            </button>
          )}
          <button
            type="button"
            onClick={() => handleCopy("csv")}
            title="Copiar como CSV"
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-neutral-600 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900"
          >
            {copiedMode === "csv" ? (
              <>
                <Check className="size-3 text-emerald-600" />
                <span className="text-emerald-700">CSV</span>
              </>
            ) : (
              <>
                <Copy className="size-3" />
                <span>CSV</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleCopy("md")}
            title="Copiar como Markdown"
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-neutral-600 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900"
          >
            {copiedMode === "md" ? (
              <>
                <Check className="size-3 text-emerald-600" />
                <span className="text-emerald-700">MD</span>
              </>
            ) : (
              <>
                <Copy className="size-3" />
                <span>MD</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            title="Baixar planilha CSV"
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-neutral-600 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900"
          >
            <Download className="size-3" />
            <span className="hidden sm:inline">.csv</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={isModal ? "Fechar visualização expandida" : "Expandir tabela"}
            aria-label={isModal ? "Fechar visualização expandida" : "Expandir tabela"}
            className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900"
          >
            {isModal ? <X className="size-3.5" /> : <Maximize2 className="size-3" />}
          </button>
        </div>
      </div>

      <div className={cn("overflow-x-auto", isModal && "flex-1 overflow-y-auto")}>
        <table className="w-full border-collapse text-left text-[13.5px]">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-neutral-200 bg-neutral-50 text-neutral-900">
              {headers.map((h, hIdx) => {
                const align = alignments[hIdx] || "left";
                const isSorted = sortCol === hIdx;
                return (
                  <th
                    key={hIdx}
                    className={cn(
                      "px-3.5 py-2.5 font-semibold select-none",
                      align === "center" && "text-center",
                      align === "right" && "text-right"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(hIdx)}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1 py-0.5 transition-colors hover:bg-neutral-200/60",
                        align === "right" && "flex-row-reverse",
                        align === "center" && "justify-center"
                      )}
                    >
                      <InlineFormattedText text={h} />
                      {isSorted ? (
                        sortDir === "asc" ? (
                          <ArrowUp className="size-3 shrink-0 text-neutral-900" />
                        ) : (
                          <ArrowDown className="size-3 shrink-0 text-neutral-900" />
                        )
                      ) : (
                        <ArrowUpDown className="size-3 shrink-0 text-neutral-400 opacity-70" />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {processedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(headers.length, 1)}
                  className="px-4 py-6 text-center text-xs text-neutral-400"
                >
                  Nenhum registro corresponde ao filtro "{query}".
                </td>
              </tr>
            ) : (
              processedRows.map((r, rIdx) => (
                <tr key={rIdx} className="transition-colors hover:bg-neutral-50/80">
                  {headers.map((_, cIdx) => {
                    const align = alignments[cIdx] || "left";
                    return (
                      <td
                        key={cIdx}
                        className={cn(
                          "px-3.5 py-2.5 text-neutral-700",
                          align === "center" && "text-center",
                          align === "right" && "text-right tabular-nums"
                        )}
                      >
                        <InlineFormattedText text={r[cIdx] || ""} />
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <>
      {renderTableSurface(false)}
      {expanded && (
        <div
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
        >
          <div onClick={(e) => e.stopPropagation()} className="flex w-full justify-center">
            {renderTableSurface(true)}
          </div>
        </div>
      )}
    </>
  );
});

/**
 * Renderizador completo de Markdown estruturado para respostas do chat e preview do Canvas:
 * Suporta títulos (#, ##, ###), tabelas interativas com filtro/ordenação/exportação,
 * citações (>), listas ordenadas/não ordenadas e código.
 */
export const FormattedText = memo(function FormattedText({ text }) {
  const sections = useMemo(() => {
    const raw = String(text || "");
    const segments = [];
    const codeRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;

    while ((match = codeRegex.exec(raw)) !== null) {
      if (match.index > lastIndex) {
        segments.push({ type: "markdown", content: raw.slice(lastIndex, match.index) });
      }
      const lang = (match[1] || "").toLowerCase();
      const chartConfig = parseChartFence(lang, match[2]);
      if (chartConfig) {
        segments.push({ type: "chart", config: chartConfig });
      } else {
        segments.push({
          type: "code",
          language: match[1] || "texto",
          code: match[2].replace(/\n$/, ""),
        });
      }
      lastIndex = codeRegex.lastIndex;
    }

    if (lastIndex < raw.length) segments.push({ type: "markdown", content: raw.slice(lastIndex) });
    return segments;
  }, [text]);

  return (
    <div className="space-y-3.5 text-[15px] leading-relaxed text-neutral-800">
      {sections.map((seg, sIdx) => {
        if (seg.type === "code") {
          return <CodeBlockView key={sIdx} language={seg.language} code={seg.code} />;
        }
        if (seg.type === "chart") {
          return <DataChartBlockView key={sIdx} config={seg.config} />;
        }

        return seg.content.split(/\n{2,}/).map((block, idx) => {
          const trimmed = block.trim();
          if (!trimmed) return null;
          const key = `${sIdx}-${idx}`;

          if (/^([-*_]){3,}$/.test(trimmed)) {
            return <hr key={key} className="my-4 border-neutral-200/80" />;
          }
          if (trimmed.startsWith("### ")) {
            return (
              <h3 key={key} className="pt-2 text-[16px] font-semibold tracking-tight text-neutral-900">
                <InlineFormattedText text={trimmed.replace(/^###\s+/, "")} />
              </h3>
            );
          }
          if (trimmed.startsWith("## ")) {
            return (
              <h2 key={key} className="border-b border-neutral-100 pt-2.5 pb-1 text-[18px] font-semibold tracking-tight text-neutral-900">
                <InlineFormattedText text={trimmed.replace(/^##\s+/, "")} />
              </h2>
            );
          }
          if (trimmed.startsWith("# ")) {
            return (
              <h1 key={key} className="pt-2 text-[21px] font-semibold tracking-tight text-neutral-900">
                <InlineFormattedText text={trimmed.replace(/^#\s+/, "")} />
              </h1>
            );
          }

          const lines = trimmed.split("\n");

          if (
            lines.length >= 2 &&
            lines[0].includes("|") &&
            /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[1].trim())
          ) {
            const parsedTable = parseMarkdownTableLines(lines);
            return (
              <ChatDataTableBlockView
                key={key}
                headers={parsedTable.headers}
                rows={parsedTable.rows}
                alignments={parsedTable.alignments}
              />
            );
          }

          if (lines.every((l) => l.trim().startsWith(">"))) {
            const quoteText = lines.map((l) => l.trim().replace(/^>\s?/, "")).join("\n");
            return (
              <blockquote
                key={key}
                className="rounded-r-2xl border-l-3 border-neutral-900 bg-neutral-50/90 px-4 py-3 text-[14.5px] text-neutral-700"
              >
                <InlineFormattedText text={quoteText} />
              </blockquote>
            );
          }

          if (lines.every((l) => /^\d+\.\s+/.test(l.trim()))) {
            return (
              <ol
                key={key}
                className="list-decimal space-y-1.5 pl-5 text-neutral-800 marker:font-medium marker:text-neutral-500"
              >
                {lines.map((line, lIdx) => (
                  <li key={lIdx} className="pl-1">
                    <InlineFormattedText text={line.trim().replace(/^\d+\.\s+/, "")} />
                  </li>
                ))}
              </ol>
            );
          }

          if (lines.every((l) => /^[-*•]\s+/.test(l.trim()))) {
            return (
              <ul
                key={key}
                className="list-disc space-y-1.5 pl-5 text-neutral-800 marker:text-neutral-400"
              >
                {lines.map((line, lIdx) => (
                  <li key={lIdx} className="pl-1">
                    <InlineFormattedText text={line.trim().replace(/^[-*•]\s+/, "")} />
                  </li>
                ))}
              </ul>
            );
          }

          return (
            <p key={key} className="whitespace-pre-line">
              <InlineFormattedText text={trimmed} />
            </p>
          );
        });
      })}
    </div>
  );
});

/**
 * Barra de entrada inteligente e expansível (AI Composer):
 * Gerencia texto autoajustável, anexos multimodais, ditado por voz em tempo real,
 * seleção de modelos e alternadores de Search, Research e Imagem.
 */
