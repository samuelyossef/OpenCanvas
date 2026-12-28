import { t } from "../i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import { WORKBOOK_MIME_TYPE, contentFromWorkbookBytes, toXlsxBytes, workbookExportName } from "../lib/canvasWorkbook";
import { PREVIOUS_SUFFIX } from "../lib/workbookEdit";
import { downloadWorkbookBytes, getWorkbookBytes, saveWorkbookBytes } from "../lib/workbookStore";
import { toastStore } from "../lib/notifications";
import { XlsxViewerPreview } from "./extend/xlsx-viewer";

/**
 * Shows the spreadsheet uploaded by the user with the original file (all sheets, merged cells,
 * formats, and formulas with their computed values). Edits are saved in this browser and
 * o botão de download exporta o estado atual como .xlsx.
 */
export default function CanvasWorkbookView({
  workbookId,
  workbookName = "",
  title,
  readOnly = false,
  revision = 0,
  hasPrevious = false,
  onWorkbookRestored,
}) {
  const [src, setSrc] = useState(null);
  const [missing, setMissing] = useState(false);
  // Latest edited version, used by the export button (the viewer's download uses the original file).
  const latestBytesRef = useRef(null);

  useEffect(() => {
    let objectUrl = null;
    let cancelled = false;
    setSrc(null);
    setMissing(false);

    getWorkbookBytes(workbookId)
      .then((bytes) => {
        if (cancelled) return;
        if (!bytes) {
          setMissing(true);
          return;
        }
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: WORKBOOK_MIME_TYPE }));
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setMissing(true);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [workbookId, revision]);

  const handleWorkbookChange = useCallback(
    (snapshot) => {
      if (!snapshot) return;
      latestBytesRef.current = snapshot;
      // The viewer already waits 350 ms before delivering each version; each version goes straight to the browser.
      saveWorkbookBytes(workbookId, snapshot).catch(() => {
        toastStore.add({
          text: t("workbook.saveFailed"),
          tone: "error",
          duration: 6000,
        });
      });
    },
    [workbookId]
  );

  const handleExport = useCallback(async () => {
    try {
      // With no edits this session, exports what is stored (the original file or the last saved version).
      const bytes = latestBytesRef.current || (await getWorkbookBytes(workbookId));
      if (!bytes) {
        toastStore.add({ text: t("workbook.notReady"), tone: "warning", duration: 4000 });
        return;
      }
      // Edited versions are already .xlsx; the original may be .csv or .ods and must be converted.
      downloadWorkbookBytes(toXlsxBytes(bytes, workbookName), workbookExportName(title), WORKBOOK_MIME_TYPE);
    } catch {
      toastStore.add({ text: t("workbook.exportFailed"), tone: "error", duration: 6000 });
    }
  }, [workbookId, title, workbookName]);

  // Brings back the version before the last chat edit. The version replaced is kept, so undoing twice redoes.
  const handleUndo = useCallback(async () => {
    try {
      const previous = await getWorkbookBytes(workbookId + PREVIOUS_SUFFIX);
      if (!previous) return;
      const current = await getWorkbookBytes(workbookId);
      await saveWorkbookBytes(workbookId, previous);
      if (current) await saveWorkbookBytes(workbookId + PREVIOUS_SUFFIX, current);
      latestBytesRef.current = null;
      onWorkbookRestored?.({
        content: contentFromWorkbookBytes(previous, "planilha.xlsx"),
        workbookRevision: revision + 1,
      });
    } catch {
      toastStore.add({ text: t("workbook.undoFailed"), tone: "error", duration: 6000 });
    }
  }, [workbookId, revision, onWorkbookRestored]);

  if (missing) {
    return (
      <div className="grid h-full place-items-center px-6 text-center text-sm text-neutral-500">
        {t("workbook.originalGone")}
      </div>
    );
  }

  if (!src) {
    return (
      <div className="grid h-full place-items-center text-sm text-neutral-400">
        Preparando planilha…
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex justify-end border-b border-neutral-200 px-3 py-2">
        <button
          type="button"
          onClick={handleExport}
          className="rounded-md px-3 py-1 text-sm text-neutral-700 hover:bg-neutral-100"
        >
          {t("workbook.exportXlsx")}
        </button>
        {hasPrevious && !readOnly && (
          <button
            type="button"
            onClick={handleUndo}
            className="rounded-md px-3 py-1 text-sm text-neutral-700 hover:bg-neutral-100"
          >
            {t("workbook.undoEdit")}
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1">
        <XlsxViewerPreview
          key={src}
          src={src}
          fileName={workbookExportName(title)}
          onWorkbookChange={readOnly ? undefined : handleWorkbookChange}
          readOnly={readOnly}
          formatBar={!readOnly}
          showDownload={false}
          showUpload={false}
          className="h-full! min-h-0 w-full rounded-none border-0"
        />
      </div>
    </div>
  );
}
