// The original PDF beside the chat or the Canvas, open at the cited page with the cited passage marked,
// to compare it with the text. The file comes from this browser and nothing is sent anywhere.
import React, { lazy, Suspense, useEffect, useState } from "react";
import { X } from "lucide-react";

import { t } from "../i18n";
import { pickOriginalFile } from "../lib/originalDocument.js";
import { loadAttachedPdfFiles, loadOcrLines } from "../services/canvasExtraction.js";

const PDFViewer = lazy(() => import("./extend/pdf-viewer"));

/** `target` is { documentKey, fileName?, page?, quote?, claim? }. A new object opens its place again. */
export default function OriginalDocumentPanel({ target, onClose }) {
  const { documentKey } = target;
  const [files, setFiles] = useState(null); // null while loading
  const [fileName, setFileName] = useState(null);
  const [src, setSrc] = useState("");
  const [highlight, setHighlight] = useState(null);
  const [notFound, setNotFound] = useState(false);
  // Share of the window the panel takes on a wide screen; the divider on its left edge changes it.
  const [widthPct, setWidthPct] = useState(52);
  const resizeBy = (pct) => setWidthPct((w) => Math.min(75, Math.max(30, pct ?? w)));

  useEffect(() => {
    let cancelled = false;
    setFiles(null);
    loadAttachedPdfFiles(documentKey)
      .catch(() => [])
      .then((loaded) => !cancelled && setFiles(loaded));
    return () => {
      cancelled = true;
    };
  }, [documentKey]);

  // A reference may name another PDF of the same send.
  useEffect(() => {
    setFileName(target.fileName ?? null);
    setNotFound(false);
  }, [target]);

  const file = files ? pickOriginalFile(files, fileName) : null;

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => {
      setSrc("");
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    let cancelled = false;
    setHighlight(null);
    if (!target.page) return undefined;
    loadOcrLines(documentKey, target.fileName, target.page).then((runs) => {
      if (!cancelled) setHighlight({ pageNumber: target.page, quote: target.quote, claim: target.claim, runs });
    });
    return () => {
      cancelled = true;
    };
  }, [documentKey, target]);

  useEffect(() => {
    const onKeyDown = (event) => {
      // An open menu closes first, and Escape in a text field belongs to that field.
      if (event.key !== "Escape" || event.defaultPrevented || event.target.closest?.("input, textarea")) return;
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const hasClaim = Boolean(target.quote || target.claim);
  // The cited page is the one shown when the name differs from the stored file (see pickOriginalFile).
  const isTargetFile = !target.fileName || file?.name === target.fileName || files?.length === 1;

  return (
    <aside
      aria-label={t("pdf.panelTitle")}
      data-slot="original-document"
      style={{ "--panel-width": `${widthPct}%` }}
      className="fixed inset-0 z-[45] flex flex-col bg-white lg:relative lg:z-auto lg:w-(--panel-width) lg:shrink-0 lg:border-t lg:border-l lg:border-neutral-200"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("pdf.resizePanel")}
        aria-valuemin={30}
        aria-valuemax={75}
        aria-valuenow={Math.round(widthPct)}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") resizeBy(widthPct + 2);
          else if (event.key === "ArrowRight") resizeBy(widthPct - 2);
          else return;
          event.preventDefault();
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
          resizeBy(((window.innerWidth - event.clientX) / window.innerWidth) * 100);
        }}
        className="absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize touch-none select-none hover:bg-neutral-300/60 focus-visible:bg-neutral-300/60 focus-visible:outline-none lg:block"
      />
      <div className="flex shrink-0 items-center gap-3 border-b border-neutral-100 py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-neutral-500">{t("pdf.panelTitle")}</p>
          {files?.length > 1 ? (
            <select
              value={file?.name ?? ""}
              onChange={(e) => setFileName(e.target.value)}
              aria-label={t("pdf.chooseFile")}
              className="max-w-full cursor-pointer truncate bg-transparent text-sm font-medium text-neutral-900"
            >
              {!file && <option value="">{fileName}</option>}
              {files.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="truncate text-sm font-medium text-neutral-900">{file?.name ?? target.fileName}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("pdf.closePanel")}
          title={t("pdf.closePanel")}
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
        >
          <X className="size-4" />
        </button>
      </div>

      {notFound && hasClaim && isTargetFile && (
        <p role="status" className="shrink-0 border-b border-neutral-100 bg-neutral-50 px-4 py-2 text-xs text-neutral-600">
          {t("pdf.passageNotFound", { page: target.page })}
        </p>
      )}

      <div className="min-h-0 flex-1">
        {files && !file ? (
          <p className="p-6 text-sm text-neutral-500">{t("canvas.pdfPagesMissing")}</p>
        ) : (
          src && (
            <Suspense fallback={null}>
              <PDFViewer
                src={src}
                fileName={file?.name}
                highlight={isTargetFile ? highlight : null}
                onHighlightResolved={(found) => setNotFound(!found)}
              />
            </Suspense>
          )
        )}
      </div>
    </aside>
  );
}
