// Pages of the original PDF, to flip through next to the extracted text. Each page is drawn in this
// browser with pdf.js: nothing is sent to a provider. Only the PDFs of this session are available.
import React, { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { fileToBase64 } from "../lib/utils.js";

export default function CanvasPdfPages({ file }) {
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const docRef = useRef(null);

  // Opens the PDF once, and releases it when the viewer goes away.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { openPdfDocument } = await import("../lib/pdfText.js");
        const doc = await openPdfDocument(await fileToBase64(file));
        if (cancelled) {
          doc.destroy();
          return;
        }
        docRef.current = doc;
        setTotal(doc.numPages);
      } catch (err) {
        if (!cancelled) setError(err?.message || "");
      }
    })();
    return () => {
      cancelled = true;
      docRef.current?.destroy();
      docRef.current = null;
    };
  }, [file]);

  // Draws the current page; the previous image is released as soon as the next one is ready.
  useEffect(() => {
    let cancelled = false;
    let url = "";
    (async () => {
      if (!docRef.current && total === 0) return;
      try {
        const { renderPdfPage } = await import("../lib/pdfText.js");
        const blob = await renderPdfPage(await waitForDoc(docRef), page);
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      } catch (err) {
        if (!cancelled) setError(err?.message || "");
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [page, total]);

  if (error) {
    return <p className="text-sm text-neutral-400">{t("canvas.pdfPagesUnavailable")}</p>;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-neutral-500">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          className="cursor-pointer rounded-md px-2 py-1 hover:bg-neutral-100 disabled:cursor-default disabled:opacity-40"
        >
          {t("canvas.prevPage")}
        </button>
        <span>{t("canvas.pageOf", { page, total })}</span>
        <button
          type="button"
          disabled={page >= total}
          onClick={() => setPage((p) => Math.min(total, p + 1))}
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
