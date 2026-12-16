import { useCallback, useEffect, useRef, useState } from "react";

import {
  applyTablesToMarkdown,
  createCanvasWorkbook,
  workbookBufferToTables,
} from "../lib/canvasSpreadsheet";
import ColumnFillPanel from "./ColumnFillPanel";
import { XlsxViewerPreview } from "./extend/xlsx-viewer";

const XLSX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function toFileName(title) {
  const base = String(title || "planilha")
    .replace(/[\\/:*?"<>|]/g, "-")
    .trim();
  return `${base || "planilha"}.xlsx`;
}

export default function CanvasSpreadsheetView({
  canvasId,
  content,
  title,
  editable = false,
  onContentChange,
}) {
  const [workbook, setWorkbook] = useState(null);
  const [src, setSrc] = useState(null);
  const [isDark, setIsDark] = useState(false);
  const contentRef = useRef(content);
  const baseContentRef = useRef(content);
  const workbookCanvasIdRef = useRef(canvasId);
  const lastEmittedRef = useRef(null);
  const [columnPanelOpen, setColumnPanelOpen] = useState(false);

  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  useEffect(() => {
    if (lastEmittedRef.current !== null && content === lastEmittedRef.current) {
      lastEmittedRef.current = null;
      return;
    }
    baseContentRef.current = content;
    workbookCanvasIdRef.current = canvasId;
    setWorkbook(createCanvasWorkbook(content, title || "Planilha"));
  }, [canvasId, content, title]);

  useEffect(() => {
    if (!workbook) {
      setSrc(null);
      return undefined;
    }

    const objectUrl = URL.createObjectURL(
      new Blob([workbook], { type: XLSX_MIME_TYPE })
    );
    setSrc(objectUrl);

    return () => URL.revokeObjectURL(objectUrl);
  }, [workbook]);

  const handleWorkbookChange = useCallback(
    (snapshot) => {
      if (!onContentChange || !snapshot) return;

      // Descarta snapshots de um conteúdo que já não está no viewer.
      if (contentRef.current !== baseContentRef.current) return;

      const tables = workbookBufferToTables(snapshot);
      const current = contentRef.current;
      const next = applyTablesToMarkdown(current, tables);
      if (!next || next === current) return;

      contentRef.current = next;
      baseContentRef.current = next;
      lastEmittedRef.current = next;
      onContentChange(next, workbookCanvasIdRef.current);
    },
    [onContentChange]
  );

  // Aplicar a coluna troca o conteúdo pelo pai; o effect acima recria a planilha com ele.
  const handleApplyColumn = useCallback(
    (next) => {
      if (!onContentChange) return;
      onContentChange(next, canvasId);
      setColumnPanelOpen(false);
    },
    [canvasId, onContentChange]
  );

  if (!workbook) return null;

  if (!src) {
    return (
      <div className="grid h-full place-items-center text-sm text-neutral-400">
        Preparando planilha…
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {editable && onContentChange && (
        <div className="flex justify-end border-b border-neutral-200 px-3 py-2">
          <button
            type="button"
            onClick={() => setColumnPanelOpen(true)}
            className="rounded-md px-3 py-1 text-sm text-neutral-700 hover:bg-neutral-100"
          >
            Preencher coluna
          </button>
        </div>
      )}
      <div className="min-h-0 flex-1">
    <XlsxViewerPreview
      key={editable ? "editable" : "preview"}
      src={src}
      fileName={toFileName(title)}
      isDark={isDark}
      onIsDarkChange={setIsDark}
      onWorkbookChange={editable ? handleWorkbookChange : undefined}
      readOnly={!editable}
      showDownload
      showUpload={false}
      className="h-full! min-h-0 w-full rounded-none border-0"
    />
      </div>
      {columnPanelOpen && (
        <ColumnFillPanel
          content={content}
          onApply={handleApplyColumn}
          onClose={() => setColumnPanelOpen(false)}
        />
      )}
    </div>
  );
}
