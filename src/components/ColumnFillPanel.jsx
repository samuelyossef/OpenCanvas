import { t } from "../i18n";
import { useEffect, useMemo, useRef, useState } from "react";

import { getGeminiApiKey, getOpenRouterApiKey } from "../config/apiKey";
import { isOpenRouterActive } from "../config/modelPrefs";
import { logEvent } from "../lib/activityLog.js";
import { addColumn, columnValues, createPlan, estimateFill, fillRows, findTable } from "../services/columnFill";
import { decide, decisionsPrice } from "../services/decisions";

const TYPES = ["choice", "yesno", "score"];

const formatUsd = (usd) => (usd < 0.001 ? "< 0.001" : usd.toFixed(3));

/**
 * Panel to fill a new Canvas column (Markdown table) using the Decisions API of the active provider.
 * The Canvas only changes on "Apply to Canvas", and uncertain cells are not written.
 */
export default function ColumnFillPanel({ content, onApply, onClose }) {
  const table = useMemo(() => findTable(content), [content]);
  const [rule, setRule] = useState("");
  const [type, setType] = useState("choice");
  const [status, setStatus] = useState("idle"); // idle | running | done
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState([]);
  const [columnName, setColumnName] = useState("");
  const [error, setError] = useState(null);
  const [price, setPrice] = useState(null);
  const abortRef = useRef(null);

  const running = status === "running";
  const needsHuman = results.filter((r) => r.verdict !== "confiável").length;

  useEffect(() => {
    let open = true;
    decisionsPrice().then((value) => open && setPrice(value));
    return () => {
      open = false;
    };
  }, []);

  const estimate = useMemo(() => {
    if (!table?.rows.length || !rule.trim()) return null;
    try {
      return estimateFill({ plan: createPlan(rule, type), headers: table.headers, rows: table.rows, pricePerToken: price });
    } catch {
      return null; // The rule is not complete yet.
    }
  }, [table, rule, type, price]);

  const run = async () => {
    setError(null);
    let plan;
    try {
      plan = createPlan(rule, type);
    } catch (err) {
      setError(err.message);
      return;
    }
    if (!table || table.rows.length === 0) {
      setError(t("fill.noRows"));
      return;
    }

    if (!isOpenRouterActive(getOpenRouterApiKey()) && !getGeminiApiKey()) {
      setError(t("key.addGeminiFirst"));
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setColumnName(plan.columnName);
    setResults([]);
    setStatus("running");
    setProgress(0);
    const startedAt = Date.now();
    logEvent({
      category: "preencher",
      message: t("fill.started", { n: table.rows.length }),
      details: { linhas: table.rows.length, colunas: table.headers.length },
    });

    try {
      const { cells, cost, model } = await fillRows({
        plan,
        headers: table.headers,
        rows: table.rows,
        signal: controller.signal,
        onProgress: setProgress,
        decide: async (args) => {
          const result = await decide({ task: "column", ...args });
          if (!result) throw new Error(t("svc.noDecisions"));
          return result;
        },
      });
      setResults(cells);
      setStatus("done");
      logEvent({
        category: "preencher",
        message: t("fill.done", { n: cells.length }),
        details: { linhas: cells.length, confirmadas: columnValues(cells).filter((v) => v !== null).length, modelo: model, custo: cost, duracaoMs: Date.now() - startedAt },
      });
    } catch (err) {
      setStatus("idle");
      logEvent({
        level: err?.name === "AbortError" ? "warn" : "error",
        category: "preencher",
        message: err?.name === "AbortError" ? t("fill.cancelled") : t("fill.failed", { msg: err?.message || t("fill.errorWord") }),
        details: { duracaoMs: Date.now() - startedAt },
      });
      // Cancelar pela própria pessoa não gera aviso: o painel já mostra o estado.
      if (err?.name !== "AbortError") {
        setError(err.message || t("fill.genericFail"));
      }
    } finally {
      abortRef.current = null;
    }
  };

  const cancel = () => abortRef.current?.abort();

  const close = () => {
    cancel();
    onClose?.();
  };

  const apply = () => {
    if (status !== "done" || results.length === 0) return;
    try {
      onApply(addColumn(content, columnName, columnValues(results)));
    } catch (err) {
      setError(err.message);
    }
  };

  const fieldClass = "rounded-md border border-neutral-300 p-2 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col gap-4 rounded-lg bg-white p-6 shadow-xl dark:bg-neutral-900">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t("fill.title")}</h2>
          <button type="button" onClick={close} className="text-neutral-500 hover:text-neutral-800" aria-label={t("fill.close")}>
            ×
          </button>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          {t("fill.type")}
          <select value={type} onChange={(e) => setType(e.target.value)} disabled={running} className={fieldClass}>
            {TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`fill.type.${value}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          {t("fill.rule")}
          <textarea
            value={rule}
            onChange={(e) => setRule(e.target.value)}
            disabled={running}
            rows={3}
            placeholder={t(`fill.placeholder.${type}`)}
            className={`resize-none ${fieldClass}`}
          />
        </label>

        {!table && <p className="text-sm text-neutral-500">{t("fill.noTable")}</p>}

        {estimate && status !== "running" && (
          <p className="text-sm text-neutral-500">
            {t(estimate.usd === null ? "fill.estimateNoPrice" : "fill.estimate", {
              requests: estimate.requests,
              tokens: estimate.tokens,
              usd: estimate.usd === null ? "" : formatUsd(estimate.usd),
            })}
          </p>
        )}

        {running && (
          <p className="text-sm text-neutral-600" role="status">
            {t("fill.progress", { done: progress, total: table.rows.length })}
          </p>
        )}

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        )}

        {status === "done" && (
          <div className="flex min-h-0 flex-col gap-2 overflow-hidden">
            <p className="text-sm text-neutral-600">{t("fill.evaluated", { n: results.length, human: needsHuman })}</p>
            <div className="min-h-0 overflow-auto rounded-md border border-neutral-200 dark:border-neutral-700">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-neutral-100 dark:bg-neutral-800">
                  <tr>
                    <th className="px-2 py-1">#</th>
                    <th className="px-2 py-1">{columnName}</th>
                    <th className="px-2 py-1">{t("fill.confidence")}</th>
                    <th className="px-2 py-1">{t("fill.verdict")}</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => {
                    const sure = r.verdict === "confiável";
                    return (
                      <tr key={i} className={`border-t border-neutral-100 dark:border-neutral-800 ${sure ? "" : "bg-amber-50 dark:bg-amber-950/40"}`}>
                        <td className="px-2 py-1">{i + 1}</td>
                        <td className={`px-2 py-1 ${sure ? "" : "italic text-neutral-500"}`}>{r.value}</td>
                        <td className="px-2 py-1">{Math.round(r.confidence * 100)}%</td>
                        <td className="px-2 py-1">{t(sure ? "fill.sure" : "fill.review")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          {running ? (
            <button type="button" onClick={cancel} className="rounded-md bg-neutral-200 px-4 py-2 text-neutral-800 hover:bg-neutral-300">
              {t("fill.cancelEval")}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={run}
                disabled={!rule.trim() || !table}
                className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {t("fill.run")}
              </button>
              {status === "done" && (
                <button
                  type="button"
                  onClick={apply}
                  className="rounded-md bg-emerald-600 px-4 py-2 text-white hover:bg-emerald-700"
                >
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
