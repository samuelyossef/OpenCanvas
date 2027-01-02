import { useMemo, useRef, useState } from "react";

import { getOpenRouterApiKey } from "../config/apiKey";
import { isOpenRouterActive } from "../config/modelPrefs";
import { t } from "../i18n";
import { logEvent } from "../lib/activityLog.js";
import { getExtension } from "../lib/fileFormats.js";
import { extractDocumentForCanvas, hasPdfFiles, rememberAttachedFiles, rememberOcrLines } from "../services/canvasExtraction.js";
import { decide, EXTRACT_PRICE_PER_TOKEN } from "../services/decisions";
import { createFields, estimateExtraction, extractAll, FIELD_TYPES, toTable } from "../services/fieldExtraction.js";
import { documentSetKey } from "../lib/ragDocuments.js";

const formatUsd = (usd) => (usd < 0.001 ? "< 0.001" : usd.toFixed(3));
const isPdf = (name) => getExtension(name) === "pdf";

/**
 * Panel that reads fields from documents (one row each) with the extraction models of OpenRouter.
 * The Canvas only changes on "Apply to Canvas", and uncertain values are not written.
 * `hidden` keeps the review while the original PDF is on screen.
 */
export default function ExtractFieldsPanel({ hidden, onApply, onOpenOriginal, onClose }) {
  const [files, setFiles] = useState([]);
  const [documents, setDocuments] = useState([]); // [{ name, pages, error? }], in file order
  const [fields, setFields] = useState([{ name: "", type: "text" }]);
  const [status, setStatus] = useState("idle"); // idle | reading | running | done
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null); // { plan, rows }
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const openRouter = isOpenRouterActive(getOpenRouterApiKey());
  const busy = status === "reading" || status === "running";

  const estimate = useMemo(() => {
    if (!documents.length) return null;
    try {
      return estimateExtraction({ plan: createFields(fields), documents, pricePerToken: EXTRACT_PRICE_PER_TOKEN });
    } catch {
      return null; // The fields are not complete yet.
    }
  }, [documents, fields]);

  // A changed input makes the previous results stale.
  const reset = () => {
    setResult(null);
    setError(null);
    setStatus("idle");
  };

  const chooseFiles = async (list) => {
    const chosen = Array.from(list || []);
    reset();
    setFiles(chosen);
    setDocuments([]);
    if (!chosen.length) return;
    setStatus("reading");
    const read = [];
    // Read on this computer, OCR included when it is on: nothing is sent yet.
    for (const file of chosen) {
      try {
        const { pages } = await extractDocumentForCanvas(file);
        read.push({ name: file.name, pages });
      } catch (err) {
        read.push({ name: file.name, pages: [], error: err.message });
      }
    }
    setDocuments(read);
    setStatus("idle");
  };

  const changeFields = (next) => {
    reset();
    setFields(next);
  };

  const run = async () => {
    setError(null);
    let plan;
    try {
      plan = createFields(fields);
    } catch (err) {
      setError(err.message);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setResult(null);
    setProgress(0);
    setStatus("running");
    const startedAt = Date.now();
    logEvent({ category: "extrair", message: t("extract.started", { n: documents.length }), details: { documentos: documents.length, campos: plan.fields.length } });
    try {
      const { rows, cost, model } = await extractAll({
        plan,
        documents,
        signal: controller.signal,
        onProgress: setProgress,
        decide: async (args) => {
          const answer = await decide({ task: "extract", ...args });
          if (!answer) throw new Error(t("svc.noDecisions"));
          return answer;
        },
      });
      setResult({ plan, rows, cost });
      setStatus("done");
      logEvent({
        category: "extrair",
        message: t("extract.done", { n: rows.length }),
        details: { documentos: rows.length, falhas: rows.filter((r) => r.error).length, modelo: model, custo: cost, duracaoMs: Date.now() - startedAt },
      });
    } catch (err) {
      setStatus("idle");
      const cancelled = err?.name === "AbortError";
      logEvent({
        level: cancelled ? "warn" : "error",
        category: "extrair",
        message: cancelled ? t("extract.cancelled") : t("extract.failed", { msg: err?.message || t("svc.unknownError") }),
        details: { duracaoMs: Date.now() - startedAt },
      });
      if (!cancelled) setError(err.message || t("svc.unknownError"));
    } finally {
      abortRef.current = null;
    }
  };

  // Keeps the PDFs in this browser, so their pages can be shown. Called only when the person asks for one.
  // shortcut: a page viewed and never applied leaves the PDF stored with no chat; clean it up if storage matters.
  const keepFiles = async () => {
    const documentKey = rememberAttachedFiles(files);
    await rememberOcrLines(documentSetKey(files), files);
    return documentKey;
  };

  const openPage = async (fileName, cell) => {
    const documentKey = await keepFiles();
    onOpenOriginal({ documentKey, fileName, page: cell.page, quote: cell.quote, claim: cell.value });
  };

  const apply = async () => {
    const documentKey = await keepFiles();
    onApply({
      content: toTable(result.plan, result.rows, t("extract.document")),
      documentKey,
      pdfPages: hasPdfFiles(files),
      ocrPages: documents.flatMap((d) => d.pages.map((p) => ({ fileName: d.name, page: p.number }))),
    });
  };

  const close = () => {
    abortRef.current?.abort();
    onClose();
  };

  const fieldClass = "rounded-md border border-neutral-300 p-2 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

  return (
    <div className={hidden ? "hidden" : "fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"}>
      <div role="dialog" aria-modal="true" aria-label={t("extract.title")} className="flex max-h-[85vh] w-full max-w-3xl flex-col gap-4 overflow-y-auto rounded-lg bg-white p-6 shadow-xl dark:bg-neutral-900">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t("extract.title")}</h2>
          <button type="button" onClick={close} className="text-neutral-500 hover:text-neutral-800" aria-label={t("fill.close")}>
            ×
          </button>
        </div>

        {!openRouter && <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t("extract.openRouterOnly")}</p>}

        <label className="flex flex-col gap-1 text-sm">
          {t("extract.documents")}
          <input
            type="file"
            multiple
            accept=".pdf,.docx,.doc,.pptx,.txt,.md"
            disabled={busy}
            onChange={(e) => chooseFiles(e.target.files)}
            className={fieldClass}
          />
        </label>
        {documents.filter((d) => d.error).map((d) => (
          <p key={d.name} className="text-sm text-red-800">{d.name}: {d.error}</p>
        ))}

        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="mb-1">{t("extract.fields")}</legend>
          {fields.map((field, i) => (
            <div key={i} className="flex gap-2">
              <input
                value={field.name}
                disabled={busy}
                placeholder={t("extract.placeholder")}
                aria-label={t("extract.fieldName", { n: i + 1 })}
                onChange={(e) => changeFields(fields.map((f, j) => (j === i ? { ...f, name: e.target.value } : f)))}
                className={`min-w-0 flex-1 ${fieldClass}`}
              />
              <select
                value={field.type}
                disabled={busy}
                aria-label={t("extract.fieldType", { n: i + 1 })}
                onChange={(e) => changeFields(fields.map((f, j) => (j === i ? { ...f, type: e.target.value } : f)))}
                className={fieldClass}
              >
                {FIELD_TYPES.map((type) => (
                  <option key={type} value={type}>{t(`extract.type.${type}`)}</option>
                ))}
              </select>
              {fields.length > 1 && (
                <button type="button" disabled={busy} onClick={() => changeFields(fields.filter((_, j) => j !== i))} aria-label={t("extract.removeField", { n: i + 1 })} className="px-2 text-neutral-500 hover:text-neutral-800">
                  ×
                </button>
              )}
            </div>
          ))}
          <button type="button" disabled={busy} onClick={() => changeFields([...fields, { name: "", type: "text" }])} className="self-start text-blue-700 hover:underline">
            {t("extract.addField")}
          </button>
        </fieldset>

        {estimate && !busy && (
          <p className="text-sm text-neutral-500">
            {t("fill.estimate", { requests: estimate.requests, tokens: estimate.tokens, usd: formatUsd(estimate.usd) })}
          </p>
        )}
        {busy && (
          <p className="text-sm text-neutral-600" role="status">
            {status === "reading" ? t("extract.reading") : t("extract.progress", { done: progress, total: documents.length })}
          </p>
        )}
        {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

        {result && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-neutral-600">{t("extract.review", { usd: formatUsd(result.cost) })}</p>
            {result.rows.filter((r) => r.cut || r.truncated).map((r) => (
              <p key={r.name} className="text-sm text-amber-800">{t("extract.cut", { name: r.name })}</p>
            ))}
            <div className="overflow-x-auto rounded-md border border-neutral-200 dark:border-neutral-700">
              <table className="w-full text-left text-sm">
                <thead className="bg-neutral-100 dark:bg-neutral-800">
                  <tr>
                    <th className="px-2 py-1">{t("extract.document")}</th>
                    {result.plan.fields.map((f) => (
                      <th key={f.key} className="px-2 py-1">{f.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr key={i} className="border-t border-neutral-100 align-top dark:border-neutral-800">
                      <td className="px-2 py-1">{row.name}</td>
                      {row.error ? (
                        <td colSpan={result.plan.fields.length} className="px-2 py-1 text-red-800">{row.error}</td>
                      ) : (
                        row.cells.map((cell, j) => (
                          <td key={j} title={cell.quote} className={`px-2 py-1 ${cell.status === "review" ? "bg-amber-50 dark:bg-amber-950/40" : ""}`}>
                            <span className={cell.status === "sure" ? "" : "italic text-neutral-500"}>
                              {cell.status === "missing" ? t("extract.missing") : (cell.value ?? t("fill.review"))}
                              {cell.status === "review" && cell.value !== null && ` (${t("fill.review")})`}
                            </span>
                            {cell.page && isPdf(row.name) && (
                              <button type="button" onClick={() => openPage(row.name, cell)} className="ml-2 text-xs text-blue-700 hover:underline">
                                {t("extract.page", { page: cell.page })}
                              </button>
                            )}
                          </td>
                        ))
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          {status === "running" ? (
            <button type="button" onClick={() => abortRef.current?.abort()} className="rounded-md bg-neutral-200 px-4 py-2 text-neutral-800 hover:bg-neutral-300">
              {t("extract.cancel")}
            </button>
          ) : (
            <>
              <button type="button" onClick={run} disabled={!openRouter || busy || !estimate?.requests} className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50">
                {t("extract.run")}
              </button>
              {result && (
                <button type="button" onClick={apply} className="rounded-md bg-emerald-600 px-4 py-2 text-white hover:bg-emerald-700">
                  {t("fill.applyToCanvas")}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
