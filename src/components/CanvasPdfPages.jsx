// Pages of the original PDF, to flip through next to the extracted text. Each page is drawn in this
// browser with pdf.js: nothing is sent to a provider. The PDF comes from this session or from this
// browser's storage (IndexedDB), so the pages are there again after a reload.
import React, { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { loadAttachedPdfFiles } from "../services/canvasExtraction.js";
import { fileToBase64 } from "../lib/utils.js";
import { destroyPdfDocument } from "../lib/pdfDocument.js";

export default function CanvasPdfPages({ documentKey, page, onPageChange }) {
  const [total, setTotal] = useState(0);
  const [src, setSrc] = useState("");
  const [status, setStatus] = useState("loading"); // loading | ready | missing | failed
  const docRef = useRef(null);

  // Opens the first PDF of the set once, and releases it when the viewer goes away.
  useEffect(() => {
    let cancelled = false;
    setSrc("");
    setTotal(0);
    setStatus("loading");
    (async () => {
      try {
        const files = await loadAttachedPdfFiles(documentKey);
        if (cancelled) return;
        if (!files.length) {
          setStatus("missing");
          return;
        }
        const { openPdfDocument } = await import("../lib/pdfText.js");
        const doc = await openPdfDocument(await fileToBase64(files[0]));
        if (cancelled) {
          destroyPdfDocument(doc);
          return;
        }
        docRef.current = doc;
        setTotal(doc.numPages);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("failed");
      }
    })();
    return () => {
      cancelled = true;
      destroyPdfDocument(docRef.current);
      docRef.current = null;
    };
  }, [documentKey]);

  // Draws the current page; the previous image is released as soon as the next one is ready.
  useEffect(() => {
    if (status !== "ready") return undefined;
    let cancelled = false;
    let url = "";
    (async () => {
      try {
        const { renderPdfPage } = await import("../lib/pdfText.js");
        const blob = await renderPdfPage(await waitForDoc(docRef), page);
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      } catch {
        if (!cancelled) setStatus("failed");
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [page, status, documentKey]);

  if (status === "missing") {
    return <p className="text-sm text-neutral-400">{t("canvas.pdfPagesMissing")}</p>;
  }
  if (status === "failed") {
    return <p className="text-sm text-neutral-400">{t("canvas.pdfPagesUnavailable")}</p>;
  }
  if (status === "loading") {
    return null;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-neutral-500">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="cursor-pointer rounded-md px-2 py-1 hover:bg-neutral-100 disabled:cursor-default disabled:opacity-40"
        >
          {t("canvas.prevPage")}
        </button>
        <span>{t("canvas.pageOf", { page, total })}</span>
        <button
          type="button"
          disabled={page >= total}
          onClick={() => onPageChange(Math.min(total, page + 1))}
          className="cursor-pointer rounded-md px-2 py-1 hover:bg-neutral-100 disabled:cursor-default disabled:opacity-40"
        >
          {t("canvas.nextPage")}
        </button>
      </div>
      {src && (
        <img
          src={src}
          alt={t("canvas.pageOf", { page, total })}
          className="w-full rounded-md border border-neutral-200 bg-white object-contain"
        />
      )}
    </div>
  );
}

// The document opens asynchronously; the render waits until it is there.
function waitForDoc(docRef) {
  return new Promise((resolve, reject) => {
    let tries = 0;
    const tick = () => {
      if (docRef.current) resolve(docRef.current);
      else if (tries++ > 200) reject(new Error("PDF não abriu"));
      else setTimeout(tick, 25);
    };
    tick();
  });
}
