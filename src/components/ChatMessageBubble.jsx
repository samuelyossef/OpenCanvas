import { t } from "../i18n";

import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Bot, ChevronDown, Copy, Download, Edit3, Eye, Loader2, PenLine, RotateCcw, Sparkles, Square, Table2, Volume2, X } from "lucide-react";

import { FormattedText } from "./ui";
import { SourcesList } from "./SourcesList";
import { CitationProvider } from "./Citation.jsx";
import { hasDocumentView } from "../lib/attachmentView.js";
import { claimForSource, withDocumentCitations } from "../lib/citationView.js";
import { ToolCallsSection } from "./ToolCallsSection";
import { AgentTaskCard } from "./AgentTaskCard";
import { isToolUseStep } from "../lib/requestMode.js";
import { removeChartBlocks } from "../lib/chartIntent.js";
import { cn } from "../lib/utils";
import { DataChartBlockView, DataTableBlockView } from "./DataElements.jsx";
import { splitChatContent } from "../lib/dataParsers.js";

// Offers to view a CSV/TSV/JSON/XML attachment as a table (with a chart) in the chat itself.
function AttachmentTablePreview({ attachment }) {
  // Opens with the chart already shown, as in the original: table and chart appear without an extra click.
  const [open, setOpen] = useState(true);
  const { table } = attachment;
  const note =
    table.totalRows > table.rows.length
      ? `${table.rows.length} de ${table.totalRows} linhas`
      : `${table.rows.length} linha(s)`;
  return (
    <div className="mt-2 text-neutral-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 transition-colors hover:bg-neutral-100"
      >
        <Table2 className="size-3" />
        <span>{open ? "Ocultar tabela" : `Ver ${attachment.name} como tabela`}</span>
        <span className="text-neutral-400">· {note}</span>
      </button>
      {open && <DataTableBlockView headers={table.headers} rows={table.rows} />}
    </div>
  );
}

// Shows the Deep Research plan: each subquestion with its status, and a button to resume unfinished ones.
/** App action waiting for the person: nothing is sent, created or changed until they confirm here. */
export function AppActionCard({ action, onDecide }) {
  const status = action.status || "pending";
  const busy = status === "running";
  const confirmLabel = t("apps.confirm");
  return (
    <div className="mt-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-[12px] text-neutral-700">
      <div className="mb-1 font-medium text-neutral-900">{t("apps.confirmTitle")}</div>
      <p className="whitespace-pre-wrap">{action.summary}</p>
      {status === "pending" && onDecide && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onDecide(true)}
            className="cursor-pointer rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            onClick={() => onDecide(false)}
            className="cursor-pointer rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
          >
            {t("apps.cancel")}
          </button>
        </div>
      )}
      {busy && <p className="mt-2 text-neutral-500">{t("apps.running")}</p>}
      {status === "done" && <p className="mt-2 text-emerald-800">{t("apps.done")}</p>}
      {status === "cancelled" && <p className="mt-2 text-neutral-500">{t("apps.cancelled")}</p>}
      {status === "failed" && (
        <p className="mt-2 text-red-700">{t("apps.failed", { detail: action.error || "" })}</p>
      )}
    </div>
  );
}

export function ResearchPlanCard({ plan, onResume, onCancel, isGenerating }) {
  const subquestions = plan?.subquestions || [];
  if (subquestions.length === 0) return null;
  const unfinished = subquestions.filter((q) => q.status !== "done").length;
  return (
    <div className="mt-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-[12px] text-neutral-700">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-medium text-neutral-900">
          {t("research.plan.title", { count: subquestions.length })}
        </span>
        {unfinished > 0 && (
          <div className="flex items-center gap-1.5">
            {onCancel && (
              <button
                type="button"
                disabled={isGenerating}
                onClick={onCancel}
                className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium text-neutral-600 transition-colors hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t("apps.cancel")}
              </button>
            )}
            {onResume && (
              <button
                type="button"
                disabled={isGenerating}
                onClick={onResume}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-neutral-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-800 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw className="size-3" />
                {t("research.resume")}
              </button>
            )}
          </div>
        )}
      </div>
      <ol className="space-y-1">
        {subquestions.map((q, index) => (
          <li key={q.id || index} className="flex items-start gap-2">
            <span className="shrink-0 text-neutral-400">{index + 1}.</span>
            <span className="flex-1">{q.text}</span>
            <span
              className={
                q.status === "done"
                  ? "shrink-0 text-emerald-700"
                  : q.status === "failed"
                    ? "shrink-0 text-red-700"
                    : "shrink-0 text-neutral-400"
              }
            >
              {t(`research.status.${q.status}`) || q.status}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export const ChatMessageBubble = memo(function ChatMessageBubble({
  message,
  onOpenInCanvas,
  onOpenAttachment,
  onDismissCanvasPrompt,
  onChooseWorkbookMode,
  onResumeResearch,
  onCancelResearch,
  onAppAction,
  onAgentAction,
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
  const isSpeakingThis = speakingId === message.id;
  const isLoadingTtsThis = loadingTtsId === message.id;
  // Only real tool or agent use is listed here; model routing and the Decisions analysis are hidden.
  const toolUseTrace = (message.agentTrace || []).filter(isToolUseStep);
  const hasAgentTelemetry = Boolean(message.thoughts || toolUseTrace.length > 0);
  // A reply the app marked as "no chart" (no request for one) never shows a ```chart block, even if the model wrote one.
  const displayText = useMemo(
    () => (message.chartAllowed === false ? removeChartBlocks(message.text || "") : message.text || ""),
    [message.chartAllowed, message.text]
  );
  const richSegments = useMemo(() => {
    if (isUser || message.generatedImageUrl) return null;
    const segments = splitChatContent(displayText);
    return segments.some((seg) => seg.type === "table" || seg.type === "chart") ? segments : null;
  }, [isUser, message.generatedImageUrl, displayText]);

  // Answers saved before the reference card have document citations with no source: they get one here.
  const citedSources = useMemo(
    () => (isUser ? [] : withDocumentCitations(message.text, message.sources || [])),
    [isUser, message.text, message.sources]
  );
  const hasStoredDocument = Boolean(message.documentKey || message.sources?.some((s) => s.documentKey));
  const openCitedPage = useCallback((source) => onOpenInCanvas(message, source), [onOpenInCanvas, message]);

  useEffect(() => {
    setDraftText(message.text || "");
  }, [message.text]);

  const handleSaveEdit = () => {
    const text = draftText.trim();
    if (!text || isGenerating) return;
    setIsEditing(false);
    onEditCommand?.(message.id, text);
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
                {t("chat.saveAndResend")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="max-w-[85%] rounded-3xl bg-neutral-100 px-4 py-3 text-[15px] leading-relaxed text-neutral-900 sm:max-w-[72%]">
              {message.attachments?.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {message.attachments.map((att, idx) => {
                    const opens = Boolean(onOpenAttachment) && hasDocumentView(att);
                    const Chip = opens ? "button" : "span";
                    return (
                      <Chip
                        key={idx}
                        {...(opens
                          ? { type: "button", title: t("attachment.open", { name: att.name }), onClick: () => onOpenAttachment(message, att) }
                          : {})}
                        className={`inline-flex items-center gap-1.5 rounded-full border border-neutral-200/80 bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 ${opens ? "cursor-pointer transition-colors hover:border-neutral-400" : ""}`}
                      >
                        <span className="rounded bg-neutral-100 px-1 py-0.2 text-[9px] font-bold text-neutral-600">
                          {att.label || "ARQ"}
                        </span>
                        <span className="max-w-[160px] truncate">{att.name}</span>
                      </Chip>
                    );
                  })}
                </div>
              )}
              <p className="whitespace-pre-line">{message.text}</p>
              {message.attachments?.some((att) => att.ocrSources) && (
                <div className="mt-2 border-t border-neutral-200/80 pt-2 text-[11px] text-neutral-500">
                  <p className="font-semibold text-neutral-600">{t("ocr.sourcesTitle")}</p>
                  <ul className="mt-1 space-y-0.5">
                    {message.attachments
                      .flatMap((att) => att.ocrSources || [])
                      .map((src, idx) => (
                        <li key={idx}>
                          {src.label}
                          {src.confidence != null && ` · ${Math.round(src.confidence * 100)}%`}
                        </li>
                      ))}
                  </ul>
                </div>
              )}
              {message.attachments?.filter((att) => att.table).map((att, idx) => (
                <AttachmentTablePreview key={`${att.name}-${idx}`} attachment={att} />
              ))}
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
                {t("chat.edit")}
              </button>
              <button
                type="button"
                onClick={() => onCopy(message.text)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
              >
                <Copy className="size-3" />
                {t("common.copy")}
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
                  {toolUseTrace.length ? ` (${toolUseTrace.length})` : ""}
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
                {toolUseTrace.length > 0 && (
                  <ToolCallsSection
                    toolCalls={toolUseTrace.map((step, sIdx) => ({
                      tool_call_id: `trace-${sIdx}`,
                      tool_name: step.type || "step",
                      tool_category: "agent",
                      message: step.title,
                      output: step.detail,
                      status: "done",
                    }))}
                  />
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
                  {t("chat.editInCanvas")}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <CitationProvider sources={citedSources} checks={message.citationChecks} onOpenPage={hasStoredDocument ? openCitedPage : null}>
          {richSegments ? (
            richSegments.map((seg, idx) => {
              if (seg.type === "table") {
                return (
                  <DataTableBlockView
                    key={idx}
                    headers={seg.table.headers}
                    rows={seg.table.rows}
                    alignments={seg.table.alignments}
                  />
                );
              }
              if (seg.type === "chart") {
                return <DataChartBlockView key={idx} config={seg.config} />;
              }
              return <FormattedText key={idx} text={seg.text} />;
            })
          ) : (
            <FormattedText text={displayText} />
          )}
          </CitationProvider>
        )}

        {message.sources?.length > 0 && (
          <div className="pt-2">
            <SourcesList
              sources={message.sources}
              claimFor={(source) => claimForSource(message.text, citedSources, source)}
              onOpenPage={hasStoredDocument ? openCitedPage : null}
            />
          </div>
        )}

        {message.agentSteps?.length > 0 && (
          <div className="pt-1">
            <ToolCallsSection toolCalls={message.agentSteps} />
          </div>
        )}

        {message.agentTask && (
          <AgentTaskCard
            task={message.agentTask}
            onAction={(type, decision) => onAgentAction?.(message.id, type, decision)}
          />
        )}

        {message.pendingAction && (
          <AppActionCard
            action={message.pendingAction}
            onDecide={onAppAction ? (approve) => onAppAction(message.id, approve) : null}
          />
        )}

        {message.researchPlan && (
          <ResearchPlanCard
            plan={message.researchPlan}
            isGenerating={isGenerating}
            onResume={onResumeResearch ? () => onResumeResearch(message) : null}
            onCancel={onCancelResearch ? () => onCancelResearch(message) : null}
          />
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
                {t("common.copy")}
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
                {isSpeakingThis ? t("app.stop") : t("app.listen")}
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
                {t("chat.editInCanvas")}
              </button>
            </div>
          )}
          {message.workbookChoice?.resolved && (
            <span className="text-xs text-neutral-500">
              {message.workbookChoice.resolved === "view" ? t("chat.openedView") : t("chat.openedEdit")}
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
                {t("chat.openInCanvas")}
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
