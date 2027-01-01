import { t } from "../i18n";
import { useMemo, useRef, useState } from "react";

import { getGeminiApiKey, getOpenRouterApiKey } from "../config/apiKey";
import { isOpenRouterActive } from "../config/modelPrefs";
import { logEvent } from "../lib/activityLog.js";
import { addColumn, createPlan, evaluateCell, findTable } from "../services/columnFill";
import { decide } from "../services/decisions";

/**
 * Panel to fill a new Canvas column (Markdown table) using the Decisions API of the active provider.
 * Evaluation runs row by row; the Canvas only changes when the user clicks "Apply to Canvas".
 */
// Linhas avaliadas ao mesmo tempo: rápido sem disparar 429 em série.
const FILL_CONCURRENCY = 3;

export default function ColumnFillPanel({ content, onApply, onClose }) {
  const table = useMemo(() => findTable(content), [content]);
  const [rule, setRule] = useState("");
  const [status, setStatus] = useState("idle"); // idle | running | done
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState([]);
  const [columnName, setColumnName] = useState("");
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const running = status === "running";
  const needsHuman = results.filter((r) => r.verdict !== "confiável").length;

  const run = async () => {
    setError(null);
    let plan;
    try {
      plan = createPlan(rule);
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
    setProgress({ done: 0, total: table.rows.length });
    const preencherInicio = Date.now();
    logEvent({
      category: "preencher",
      message: `${t("fill.started", { n: table.rows.length })}`,
      details: { linhas: table.rows.length, colunas: table.headers.length },
    });

    const collected = [];
    let cost = 0;
    try {
      // Rows run in small parallel groups; results keep the row order.
      const ordered = new Array(table.rows.length);
      let nextIndex = 0;
      const worker = async () => {
        while (nextIndex < table.rows.length) {
          const index = nextIndex;
          nextIndex += 1;
          const state = `Colunas: ${table.headers.join(", ")}\nLinha: ${table.rows[index].join(" | ")}`;
          ordered[index] = await evaluateCell({
            state,
            plan,
            signal: controller.signal,
            decide: async (args) => {
              const result = await decide({ task: "column", ...args });
              if (!result) throw new Error(t("svc.noDecisions"));
              cost += result.usage?.cost || 0;
              return result;
            },
          });
          setProgress((p) => ({ done: p.done + 1, total: table.rows.length }));
        }
      };
      const groupSize = Math.min(FILL_CONCURRENCY, table.rows.length);
      await Promise.all(Array.from({ length: groupSize }, worker));
      collected.push(...ordered);
      setResults(collected);
      setStatus("done");
      const confirmadas = collected.filter((c) => c.verdict === "confiável").length;
      logEvent({
        category: "preencher",
        message: `${t("fill.done", { n: collected.length })}`,
        details: { linhas: collected.length, confirmadas, modelo: collected[0]?.model, custo: cost, duracaoMs: Date.now() - preencherInicio },
      });
    } catch (err) {
      setStatus("idle");
      logEvent({
        level: err?.name === "AbortError" ? "warn" : "error",
        category: "preencher",
        message: err?.name === "AbortError" ? t("fill.cancelled") : t("fill.failed", { msg: err?.message || t("fill.errorWord") }),
        details: { duracaoMs: Date.now() - preencherInicio },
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
      const next = addColumn(content, columnName, results.map((r) => r.value));
      onApply(next);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col gap-4 rounded-lg bg-white p-6 shadow-xl dark:bg-neutral-900">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Preencher coluna</h2>
          <button type="button" onClick={close} className="text-neutral-500 hover:text-neutral-800" aria-label="Fechar">
            ×
          </button>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          Regra (ex.: Urgência: Baixa/Média/Alta/Crítica)
          <textarea
            value={rule}
            onChange={(e) => setRule(e.target.value)}
            disabled={running}
            rows={3}
            placeholder={t("fill.namePlaceholder")}
            className="resize-none rounded-md border border-neutral-300 p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </label>

        {!table && (
          <p className="text-sm text-neutral-500">Este Canvas não tem uma tabela para preencher.</p>
        )}

        {running && (
          <p className="text-sm text-neutral-600">
            Avaliando linha {progress.done + 1} de {progress.total}…
          </p>
        )}

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        )}

        {status === "done" && (
          <div className="flex min-h-0 flex-col gap-2 overflow-hidden">
            <p className="text-sm text-neutral-600">
              {t("fill.evaluated", { n: results.length, human: needsHuman })}
            </p>
            <div className="min-h-0 overflow-auto rounded-md border border-neutral-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-neutral-100">
                  <tr>
                    <th className="px-2 py-1">#</th>
                    <th className="px-2 py-1">{columnName}</th>
                    <th className="px-2 py-1">Confiança</th>
                    <th className="px-2 py-1">Veredito</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => (
                    <tr key={i} className="border-t border-neutral-100">
                      <td className="px-2 py-1">{i + 1}</td>
                      <td className="px-2 py-1">{r.value}</td>
                      <td className="px-2 py-1">{Math.round(r.confidence * 100)}%</td>
                      <td className="px-2 py-1">{r.verdict}</td>
                    </tr>
                  ))}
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
                Avaliar linhas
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
