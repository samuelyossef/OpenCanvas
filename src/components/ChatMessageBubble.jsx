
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

import { FormattedText } from "./ui";
import { SourcesList } from "./SourcesList";
import { cn, extractMarkdownTables } from "../lib/utils";

export const ChatMessageBubble = memo(function ChatMessageBubble({
  message,
  onOpenInCanvas,
  onDismissCanvasPrompt,
  onChooseWorkbookMode,
  onCopy,
  onSpeak,
  speakingId,
  loadingTtsId,
  onEditCommand,
  isGenerating,
}) {
  const isUser = message.role === "user";
  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState(message.text || "");
  const [showThoughts, setShowThoughts] = useState(false);
  const [copiedTableIdx, setCopiedTableIdx] = useState(null);
  const isSpeakingThis = speakingId === message.id;
  const isLoadingTtsThis = loadingTtsId === message.id;
  const hasAgentTelemetry = Boolean(message.thoughts || message.agentTrace?.length > 0);
  const extractedTables = useMemo(
    () => (!isUser && !message.generatedImageUrl ? extractMarkdownTables(message.text || "") : []),
    [isUser, message.generatedImageUrl, message.text]
  );

  useEffect(() => {
    setDraftText(message.text || "");
  }, [message.text]);

  const handleSaveEdit = () => {
    const text = draftText.trim();
    if (!text || isGenerating) return;
    setIsEditing(false);
    onEditCommand?.(message.id, text);
  };

  const handleCopyExtractedCsv = (table, idx) => {
    navigator.clipboard?.writeText(table.csv);
    setCopiedTableIdx(idx);
    window.setTimeout(() => setCopiedTableIdx(null), 1600);
  };

  const handleDownloadExtractedCsv = (table) => {
    const blob = new Blob(["\uFEFF" + table.csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tabela-${table.index}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (isUser) {
    return (
      <div
        className="group flex flex-col items-end gap-1.5"
        style={{ contentVisibility: "auto", containIntrinsicSize: "auto 68px" }}
      >
        {isEditing ? (
          <div className="w-full max-w-[85%] rounded-3xl border border-neutral-300 bg-white p-3.5 shadow-sm sm:max-w-[72%]">
            <textarea
              autoFocus
              rows={3}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSaveEdit();
                } else if (e.key === "Escape") {
                  setDraftText(message.text || "");
                  setIsEditing(false);
                }
              }}
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-neutral-900 outline-none"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftText(message.text || "");
                  setIsEditing(false);
                }}
                className="cursor-pointer rounded-full px-3 py-1 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!draftText.trim() || isGenerating}
                onClick={handleSaveEdit}
                className="cursor-pointer rounded-full bg-neutral-900 px-3.5 py-1 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                Salvar e reenviar
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="max-w-[85%] rounded-3xl bg-neutral-100 px-4 py-3 text-[15px] leading-relaxed text-neutral-900 sm:max-w-[72%]">
              {message.attachments?.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {message.attachments.map((att, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200/80 bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-700"
                    >
                      <span className="rounded bg-neutral-100 px-1 py-0.2 text-[9px] font-bold text-neutral-600">
                        {att.label || "ARQ"}
                      </span>
                      <span className="max-w-[160px] truncate">{att.name}</span>
                    </span>
                  ))}
                </div>
              )}
              <p className="whitespace-pre-line">{message.text}</p>
            </div>

            <div className="flex items-center gap-1 pr-1 opacity-75 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => {
                  setDraftText(message.text || "");
                  setIsEditing(true);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-800 disabled:opacity-40"
              >
                <Edit3 className="size-3" />
                Editar
              </button>
              <button
                type="button"
                onClick={() => onCopy(message.text)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
              >
                <Copy className="size-3" />
                Copiar
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      className="group flex flex-col items-start gap-2.5"
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 140px" }}
    >
      <div className="w-full max-w-[740px] space-y-3">
        {message.modelUsed && (
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-400">
            <Sparkles className="size-3" />
            <span>{message.modelUsed}</span>
          </div>
        )}

        {hasAgentTelemetry && (
          <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50/70">
            <button
              type="button"
              onClick={() => setShowThoughts((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2 text-left text-[11px] font-medium text-neutral-600 transition-colors hover:text-neutral-900"
            >
              <span className="flex items-center gap-1.5">
                <Bot className="size-3.5 text-neutral-700" />
                <span>
                  Raciocínio e etapas do agente
                  {message.agentTrace?.length ? ` (${message.agentTrace.length})` : ""}
                </span>
              </span>
              <ChevronDown
                className={cn(
                  "size-3.5 text-neutral-400 transition-transform",
                  showThoughts && "rotate-180"
                )}
              />
            </button>

            {showThoughts && (
              <div className="space-y-2.5 border-t border-neutral-200/70 px-3.5 py-3 text-xs text-neutral-600">
                {message.agentTrace?.length > 0 && (
                  <ul className="space-y-1">
                    {message.agentTrace.map((step, sIdx) => (
                      <li key={sIdx} className="flex items-start gap-2 text-[11px]">
                        <span className="mt-1 size-1.5 shrink-0 rounded-full bg-neutral-400" />
                        <div className="min-w-0">
                          <span className="font-medium text-neutral-800">{step.title}</span>
                          {step.detail && (
                            <span className="ml-1.5 font-mono text-[10px] text-neutral-400">
                              {step.detail}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {message.thoughts && (
                  <p className="whitespace-pre-line rounded-xl bg-white p-2.5 text-[11.5px] leading-relaxed text-neutral-600">
                    {message.thoughts}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {message.mcpCalls?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {message.mcpCalls.map((call, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 px-3 py-1.5 text-[11px] text-emerald-900"
              >
                <Plug className="size-3.5 shrink-0 text-emerald-700" />
                <span className="font-semibold">{call.result?.app || "Google MCP"}</span>
                <span className="text-emerald-700">· {call.name}</span>
              </div>
            ))}
          </div>
        )}

        {message.generatedImageUrl ? (
          <div className="overflow-hidden border border-neutral-200 bg-neutral-50">
            <img
              src={message.generatedImageUrl}
              alt={message.text || "Imagem gerada"}
              className="max-h-[460px] w-full rounded-none bg-white object-contain"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200/80 bg-white px-3.5 py-2.5 text-xs">
              <span className="truncate text-neutral-500">{message.text}</span>
              <div className="flex items-center gap-1.5">
                <a
                  href={message.generatedImageUrl}
                  download="nano-banana.png"
                  className="inline-flex items-center gap-1 rounded-full border border-neutral-200 px-2.5 py-1 font-medium text-neutral-700 transition-colors hover:bg-neutral-100"
                >
                  <Download className="size-3" />
                  Baixar
                </a>
                <button
                  type="button"
                  onClick={() => onOpenInCanvas(message)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-neutral-900 px-2.5 py-1 font-medium text-white transition-opacity hover:opacity-90"
                >
                  <PenLine className="size-3" />
                  Editar no Canvas
                </button>
              </div>
            </div>
          </div>
        ) : (
          <FormattedText text={message.text} />
        )}

        {extractedTables.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-neutral-200/80 bg-neutral-50/80 px-3 py-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-neutral-600">
              <FileSpreadsheet className="size-3.5 text-neutral-500" />
              <span>
                {extractedTables.length === 1
                  ? "1 tabela extraída"
                  : `${extractedTables.length} tabelas extraídas`}
              </span>
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-1">
              {extractedTables.map((tbl, idx) => (
                <div key={idx} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleCopyExtractedCsv(tbl, idx)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-neutral-200 bg-white px-2 py-0.5 font-medium text-neutral-700 transition-colors hover:bg-neutral-100"
                  >
                    {copiedTableIdx === idx ? (
                      <Check className="size-2.5 text-emerald-600" />
                    ) : (
                      <Copy className="size-2.5" />
                    )}
                    <span>{extractedTables.length > 1 ? `CSV #${tbl.index}` : "Copiar CSV"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadExtractedCsv(tbl)}
                    title={`Baixar Tabela ${tbl.index} em CSV`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-neutral-200 bg-white px-2 py-0.5 font-medium text-neutral-700 transition-colors hover:bg-neutral-100"
                  >
                    <Download className="size-2.5" />
                    <span>.csv</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {message.sources?.length > 0 && (
          <div className="pt-2">
            <SourcesList sources={message.sources} />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {!message.generatedImageUrl && (
            <>
              <button
                type="button"
                onClick={() => onCopy(message.text)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
              >
                <Copy className="size-3.5" />
                Copiar
              </button>

              <button
                type="button"
                onClick={() => onSpeak(message.id, message.text)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs transition-colors",
                  isSpeakingThis
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800"
                )}
              >
                {isLoadingTtsThis ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : isSpeakingThis ? (
                  <Square className="size-3 fill-current" />
                ) : (
                  <Volume2 className="size-3.5" />
                )}
                {isSpeakingThis ? "Parar" : "Ouvir"}
              </button>
            </>
          )}

          {message.workbookChoice && !message.workbookChoice.resolved && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onChooseWorkbookMode(message, "view")}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
              >
                <Eye className="size-3" />
                Visualizar
              </button>
              <button
                type="button"
                onClick={() => onChooseWorkbookMode(message, "edit")}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-white hover:bg-neutral-700"
              >
                <PenLine className="size-3" />
                Editar no Canvas
              </button>
            </div>
          )}
          {message.workbookChoice?.resolved && (
            <span className="text-xs text-neutral-500">
              {message.workbookChoice.resolved === "view" ? "Aberta para visualizar" : "Aberta para editar"}
            </span>
          )}

          {message.isDocument && !message.dismissedCanvasPrompt && !message.generatedImageUrl && (
            <div className="ml-auto flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50/90 py-0.5 pr-1 pl-2.5 text-xs">
              <button
                type="button"
                onClick={() => onOpenInCanvas(message)}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-neutral-800 transition-colors hover:text-neutral-950"
              >
                <PenLine className="size-3" />
                Abrir no Canvas
              </button>
              <button
                type="button"
                onClick={() => onDismissCanvasPrompt(message.id)}
                aria-label="Dispensar sugestão"
                className="grid size-5 cursor-pointer place-items-center rounded-full text-neutral-400 hover:bg-neutral-200/70 hover:text-neutral-800"
              >
                <X className="size-3" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

/** Área principal de visualização e edição documental no modo Canvas */
