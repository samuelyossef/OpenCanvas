import { t } from "../i18n";

import React, { lazy, memo, Suspense } from "react";

import "./ui";
import { SourcesList } from "./SourcesList";

import CanvasRichDocument from "./CanvasRichDocument";
import CanvasImageEditor from "./CanvasImageEditor";
const CanvasSpreadsheetView = lazy(() => import("./CanvasSpreadsheetView"));
const CanvasWorkbookView = lazy(() => import("./CanvasWorkbookView"));

export const CanvasDocumentView = memo(function CanvasDocumentView({
  canvasChatId,
  canvasData,
  canvasTab,
  isPureTextCanvas,
  isSpreadsheetCanvas,
  spreadsheetEditable,
  onUpdateCanvasData,
  onNotify,
  onGenerateImage,
}) {
  if (canvasData?.mode === "image" && canvasData?.imageUrl) {
    return (
      <div className="mx-auto flex h-full w-full max-w-5xl flex-col">
        <CanvasImageEditor
          key={canvasChatId}
          imageUrl={canvasData.imageUrl}
          title={canvasData.title}
          onChange={(dataUrl) =>
            onUpdateCanvasData?.(
              { imageUrl: dataUrl, imageBase64: dataUrl.split(",")[1] || "", imageMimeType: "image/png" },
              canvasChatId
            )
          }
          onNotify={onNotify}
          onGenerate={onGenerateImage}
        />
      </div>
    );
  }

  if (canvasData?.mode === "workbook" && canvasData?.workbookId) {
    return (
      <div className="h-full min-h-0 w-full">
        <Suspense
          fallback={
            <div className="grid h-full place-items-center text-sm text-neutral-400">
              {t("canvas.loadingSheet")}
            </div>
          }
        >
          <CanvasWorkbookView
            workbookId={canvasData.workbookId}
            workbookName={canvasData.workbookName || ""}
            title={canvasData.title || "Planilha"}
            readOnly={Boolean(canvasData.workbookReadOnly)}
          />
        </Suspense>
      </div>
    );
  }

  if (isSpreadsheetCanvas) {
    return (
      <div className="h-full min-h-0 w-full">
        <Suspense
          fallback={
            <div className="grid h-full place-items-center text-sm text-neutral-400">
              {t("canvas.loadingSheet")}
            </div>
          }
        >
          <CanvasSpreadsheetView
            key={spreadsheetEditable ? "editor" : "preview"}
            canvasId={canvasChatId}
            content={canvasData?.content || ""}
            title={canvasData?.title || "Planilha"}
            editable={spreadsheetEditable}
            onContentChange={(content, chatId) =>
              onUpdateCanvasData({ content }, chatId)
            }
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[740px]">
      {canvasTab === "editor" ? (
        <div className="space-y-4">
          <input
            type="text"
            value={canvasData?.title || ""}
            onChange={(e) => onUpdateCanvasData({ title: e.target.value })}
            placeholder="Título do documento…"
            className="w-full bg-transparent text-2xl font-semibold tracking-tight text-neutral-900 placeholder-neutral-300 outline-none sm:text-3xl"
          />
          <textarea
            value={canvasData?.content || ""}
            onChange={(e) => onUpdateCanvasData({ content: e.target.value })}
            placeholder={t("canvas.docPlaceholder")}
            className="min-h-[62dvh] w-full resize-none bg-transparent text-[15px] leading-relaxed text-neutral-800 placeholder-neutral-300 outline-none"
          />
        </div>
      ) : (
        <article className="space-y-5">
          {canvasData?.title && (
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 sm:text-3xl">
              {canvasData.title}
            </h1>
          )}

          {canvasData?.content ? (
            <CanvasRichDocument
              content={canvasData.content}
              onContentChange={(content) => onUpdateCanvasData({ content }, canvasChatId)}
            />
          ) : (
            <p className="py-12 text-center text-sm text-neutral-400">
              {isPureTextCanvas
                ? t("canvas.emptyDocHint")
                : t("canvas.noContentYet")}
            </p>
          )}

          {canvasData?.sources?.length > 0 && (
            <div className="border-t border-neutral-100 pt-4">
              <SourcesList sources={canvasData.sources} title="Fontes consultadas" />
            </div>
          )}

          {canvasData?.ocrSources?.length > 0 && (
            <div className="border-t border-neutral-100 pt-4">
              <p className="mb-1.5 text-[11px] font-medium text-neutral-500">{t("ocr.sourcesTitle")}</p>
              <ol className="space-y-1 text-[12px] leading-snug text-neutral-600">
                {canvasData.ocrSources.map((src, i) => (
                  <li key={`${src.label}-${i}`}>
                    <span className="text-neutral-400">[{i + 1}]</span> {src.label}
                    {src.confidence != null && (
                      <span className="text-neutral-400"> · confiança {Math.round(src.confidence * 100)}%</span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </article>
      )}
    </div>
  );
});

/** Página dedicada de Configurações (Agentes & Skills, Google Workspace MCP e Geral) */
