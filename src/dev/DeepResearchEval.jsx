// Dev-only page (npm run dev, then open /?eval=deep-research). Not part of the production build.
// It runs in the browser with the key already saved there; the key is never read or shown here.
// Each question runs only after a click, and broad mode also asks for the plan approval as the app does.
import { useState } from "react";
import questionsFile from "../../evals/deep-research-questions.json";
import { callGeminiDecisionsAPI, callGeminiTextAPI } from "../services/gemini";
import { runResearchForChat } from "../services/deepResearchRunner";
import { makeCoverageCheck } from "../services/deepResearchCoverage";
import { EVAL_MODEL, makeCallCounter, scoreRun, summarize } from "../services/deepResearchEval";
import { getOpenRouterApiKey } from "../config/apiKey";
import { isOpenRouterActive } from "../config/modelPrefs";
import { getFunctionPrefs, setFunctionPrefs } from "../config/openrouterPrefs";

const SHOW_TEXT = 600;

export function DeepResearchEval() {
  const [rows, setRows] = useState({});
  const [busy, setBusy] = useState(null);
  const ready = isOpenRouterActive(getOpenRouterApiKey());
  const questions = questionsFile.questions;
  const list = questions.map((q) => rows[q.id]).filter(Boolean);
  const totals = summarize(list);

  async function runOne(q) {
    if (!window.confirm(`Rodar ${q.id} (${q.mode}) com ${EVAL_MODEL}? Isso gasta créditos.`)) return;
    const previous = getFunctionPrefs("chat");
    const controller = new AbortController();
    const counter = makeCallCounter((args) =>
      callGeminiTextAPI({
        modelChoice: "Auto",
        history: [],
        files: [],
        decisionInsights: null,
        enabledSkills: {},
        ...args,
        signal: controller.signal,
      })
    );
    setBusy(q.id);
    setFunctionPrefs("chat", { model: EVAL_MODEL, fallbacks: [] });
    let result = null;
    let error = null;
    let cancelled = false;
    try {
      result = await runResearchForChat({
        question: q.text,
        callText: counter.callText,
        callDecisions: ({ prompt, signal }) => callGeminiDecisionsAPI({ prompt, files: [], signal }),
        approve: ({ plan }) =>
          window.confirm(`Plano com ${plan.subquestions.length} subperguntas (modo amplo). Aprovar esta execução?`),
        checkCoverage: makeCoverageCheck({ hasOpenRouterKey: true, signal: controller.signal }),
        signal: controller.signal,
      });
      cancelled = Boolean(result?.cancelled);
    } catch (err) {
      error = err;
    } finally {
      setFunctionPrefs("chat", { model: previous.model, fallbacks: previous.fallbacks });
      setBusy(null);
    }
    const scored = scoreRun({ expectedMode: q.mode, result, calls: counter.count(), error });
    const row = {
      id: q.id,
      mode: q.mode,
      question: q.text,
      cancelled,
      error: error ? String(error.message ?? error) : null,
      text: result?.text ?? "",
      sources: (result?.sources ?? []).map((s) => ({ index: s.index, title: s.title, url: s.uri ?? s.url, domain: s.domain })),
      invalidCitations: result?.invalidCitations ?? [],
      ...scored,
    };
    setRows((prev) => ({ ...prev, [q.id]: row }));
  }

  function download() {
    const blob = new Blob([JSON.stringify({ model: EVAL_MODEL, totals, rows: list }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "deep-research-eval.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", padding: 24, maxWidth: 1100, margin: "0 auto" }}>
      <h1 style={{ fontSize: 22 }}>Avaliação do Deep Research (modo dev)</h1>
      <p>Modelo: <code>{EVAL_MODEL}</code> via OpenRouter. Cada pergunta roda só com o seu clique.</p>
      {!ready && (
        <p style={{ color: "#b00020" }}>
          OpenRouter não está ativo neste navegador. Ative o provedor OpenRouter com a sua chave salva e recarregue a página.
        </p>
      )}
      <p>
        Total: {totals.total} · falhas: {totals.failed} · modo como esperado: {totals.modeMatches} · dentro do teto: {totals.withinCap} ·
        citações inválidas: {totals.invalidCitations} · chamadas de texto: {totals.calls}
      </p>
      <button onClick={download} disabled={list.length === 0} style={{ marginBottom: 16 }}>Baixar JSON</button>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr>
            <th align="left">Id</th><th align="left">Modo</th><th align="left">Pergunta</th>
            <th>Chamadas</th><th>Teto</th><th>Modo obtido</th><th>Citações</th><th>Inválidas</th><th>Fontes</th><th />
          </tr>
        </thead>
        <tbody>
          {questions.map((q) => {
            const r = rows[q.id];
            return (
              <tr key={q.id} style={{ borderTop: "1px solid #ddd", verticalAlign: "top" }}>
                <td>{q.id}</td>
                <td>{q.mode}</td>
                <td style={{ maxWidth: 320 }}>
                  {q.text}
                  {r && (
                    <div style={{ marginTop: 6, whiteSpace: "pre-wrap", color: "#333" }}>
                      {r.error ? `Erro: ${r.error}` : r.cancelled ? "Cancelado na aprovação do plano." : r.text.slice(0, SHOW_TEXT)}
                    </div>
                  )}
                </td>
                <td align="center">{r ? r.calls : "-"}</td>
                <td align="center">{r ? r.cap : "-"}</td>
                <td align="center">{r ? `${r.modeGot ?? "-"}${r.modeMatch ? " ✓" : ""}` : "-"}</td>
                <td align="center">{r ? r.citations : "-"}</td>
                <td align="center">{r ? r.invalidCitations : "-"}</td>
                <td align="center">{r ? `${r.sources} (${r.domains} domínios)` : "-"}</td>
                <td>
                  <button onClick={() => runOne(q)} disabled={!ready || busy !== null}>
                    {busy === q.id ? "Rodando..." : r ? "Rodar de novo" : "Rodar"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
