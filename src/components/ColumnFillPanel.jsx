import { useMemo, useRef, useState } from "react";

import { getFunctionPrefs } from "../config/openrouterPrefs";
import { attachmentMeta, logEvent } from "../lib/activityLog.js";
import { toastStore } from "../lib/notifications";
import { addColumn, createPlan, evaluateCell, findTable } from "../services/columnFill";
import { openRouterDecisions } from "../services/openrouter";

/**
 * Painel para preencher uma coluna nova do Canvas (tabela Markdown) com a Decisions API do OpenRouter.
 * A avaliação roda linha a linha; o Canvas só muda quando a pessoa clica em "Aplicar ao Canvas".
 */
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
      setError("Este Canvas não tem linhas de dados para preencher.");
      return;
    }

    const prefs = getFunctionPrefs("decisions") || {};
    const controller = new AbortController();
    abortRef.current = controller;
    setColumnName(plan.columnName);
    setResults([]);
    setStatus("running");
    setProgress({ done: 0, total: table.rows.length });
    const preencherInicio = Date.now();
    logEvent({
      category: "preencher",
      message: `Preencher coluna iniciado · ${table.rows.length} linha(s)`,
      details: { linhas: table.rows.length, colunas: table.headers.length, modelo: prefs.model, reserva: prefs.fallbacks || [] },
    });

    const collected = [];
    try {
      for (let index = 0; index < table.rows.length; index += 1) {
        const state = `Colunas: ${table.headers.join(", ")}\nLinha: ${table.rows[index].join(" | ")}`;
        const evaluation = await evaluateCell({
          state,
          plan,
          signal: controller.signal,
          decide: (args) =>
            openRouterDecisions({
              model: prefs.model,
              fallbacks: prefs.fallbacks || [],
              ...args,
            }),
        });
        collected.push(evaluation);
        setProgress({ done: index + 1, total: table.rows.length });
      }
      setResults(collected);
      setStatus("done");
      const confirmadas = collected.filter((c) => c.verdict === "confirmado" || c.verdict === "alta confiança").length;
      logEvent({
        category: "preencher",
        message: `Preencher coluna concluído · ${collected.length} linha(s)`,
        details: { linhas: collected.length, confirmadas, duracaoMs: Date.now() - preencherInicio },
      });
    } catch (err) {
      setStatus("idle");
      logEvent({
        level: err?.name === "AbortError" ? "warn" : "error",
        category: "preencher",
        message: err?.name === "AbortError" ? "Preencher coluna cancelado" : `Preencher coluna falhou: ${err?.message || "erro"}`,
        details: { duracaoMs: Date.now() - preencherInicio },
      });
      if (err?.name === "AbortError") {
        toastStore.add({ text: "Preenchimento cancelado.", tone: "neutral" });
      } else {
        setError(err.message || "Falha ao preencher a coluna.");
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
      toastStore.add({ text: `Coluna "${columnName}" aplicada.`, tone: "success" });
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
            placeholder="Nome da coluna: opção 1/opção 2/..."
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
              {results.length} linhas avaliadas. {needsHuman} precisam de revisão humana.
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
              Cancelar avaliação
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
                  Aplicar ao Canvas
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
