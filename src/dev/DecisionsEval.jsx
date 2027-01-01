// Dev-only page (npm run dev, then open /?eval=decisions). Not part of the production build.
// It runs in the browser with the OpenRouter key already saved there; the key is never read or shown here.
// Only the test cases of evals/ are sent, and only after a click and a confirmation.
import { useRef, useState } from "react";
import casesFile from "../../evals/decisions-cases.json";
import { getOpenRouterApiKey } from "../config/apiKey";
import { bestThreshold, EVAL_MODELS, EVAL_QUESTIONS, localRaw, readRouting, score, timing } from "../services/decisionsEval";
import { buildDecisionsText } from "../services/decisionsInput";
import { DECISION_QUESTIONS } from "../services/gemini";
import { openRouterDecisions } from "../services/openrouter";
import { toDecisionsQuestions } from "../services/openrouterDecisions";
import { needsRouting } from "../lib/utils";
import { SearchEval } from "./SearchEval";
import { CitationEval } from "./CitationEval";
import { ColumnEval } from "./ColumnEval";

const { cases } = casesFile;
const LANGS = ["pt", "en", "es"];
const TIMEOUT_MS = 15000;
// About 1,300 input tokens per case at the list price of the four models (estimate, not a measure).
const ESTIMATED_USD_PER_CALL = 0.00009;
const OFFERED = Object.keys(DECISION_QUESTIONS.skill.criteria);
const LOCAL = Object.fromEntries(cases.map((c) => [c.id, localRaw(c)]));
const tune = cases.filter((c) => c.split === "tune");
const check = cases.filter((c) => c.split === "check");
const pct = ({ right, total }) => (total ? `${Math.round((right / total) * 100)}%` : "-");
const yesNo = (value) => (value ? "sim" : "não");

export function DecisionsEval() {
  const [runs, setRuns] = useState({});
  const [busy, setBusy] = useState(null);
  const [failure, setFailure] = useState("");
  const controllerRef = useRef(null);
  const ready = Boolean(getOpenRouterApiKey());

  async function run(models) {
    const calls = models.length * cases.length;
    const cost = (calls * ESTIMATED_USD_PER_CALL).toFixed(2);
    if (!window.confirm(`Fazer ${calls} chamadas ao OpenRouter, cobradas na sua chave? Estimativa: US$ ${cost}.`)) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setFailure("");
    const questions = toDecisionsQuestions(DECISION_QUESTIONS);
    try {
      for (const model of models) {
        setRuns((prev) => ({ ...prev, [model]: {} }));
        for (const c of cases) {
          setBusy(`${model} · ${c.id}`);
          const startedAt = performance.now();
          let row;
          try {
            const result = await openRouterDecisions({
              model,
              state: buildDecisionsText(c.text, c.files ?? []),
              questions,
              signal: controller.signal,
              timeoutMs: TIMEOUT_MS,
            });
            row = { answers: result.answers, cost: result.usage?.cost ?? null };
          } catch (error) {
            if (error?.name === "AbortError" || error?.status === 401) throw error;
            row = { answers: {}, error: String(error?.message ?? error) };
          }
          row.ms = Math.round(performance.now() - startedAt);
          setRuns((prev) => ({ ...prev, [model]: { ...prev[model], [c.id]: row } }));
        }
      }
    } catch (error) {
      setFailure(error?.name === "AbortError" ? "Parado." : String(error?.message ?? error));
    }
    setBusy(null);
  }

  function download() {
    const blob = new Blob([JSON.stringify({ date: new Date().toISOString(), runs }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "decisions-eval.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const sources = [
    { name: "regra local", raws: LOCAL, offered: undefined, rows: null },
    ...EVAL_MODELS.filter((model) => runs[model]).map((model) => ({
      name: model,
      raws: Object.fromEntries(Object.entries(runs[model]).map(([id, row]) => [id, readRouting(row.answers)])),
      offered: OFFERED,
      rows: Object.values(runs[model]),
    })),
  ];

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", padding: 24, maxWidth: 1200, margin: "0 auto", fontSize: 13 }}>
      <h1 style={{ fontSize: 22 }}>Avaliação do Decisions (modo dev)</h1>
      <p>{cases.length} casos via OpenRouter. Nada é enviado sem o seu clique.</p>
      {!ready && <p style={{ color: "#b00020" }}>Salve uma chave do OpenRouter no app e recarregue a página.</p>}
      <p>
        {EVAL_MODELS.map((model) => (
          <button key={model} onClick={() => run([model])} disabled={!ready || busy !== null} style={{ marginRight: 8 }}>
            Rodar {model}
          </button>
        ))}
        <button onClick={() => run(EVAL_MODELS)} disabled={!ready || busy !== null} style={{ marginRight: 8 }}>Rodar todos</button>
        <button onClick={() => controllerRef.current?.abort()} disabled={busy === null} style={{ marginRight: 8 }}>Parar</button>
        <button onClick={download} disabled={Object.keys(runs).length === 0}>Baixar JSON</button>
      </p>
      {busy && <p>Rodando {busy}…</p>}
      {failure && <p style={{ color: "#b00020" }}>{failure}</p>}
      <p>
        O app chama o Decisions quando o filtro local vê mais que saudação ou agradecimento:{" "}
        {LANGS.map((lang) => `${lang} ${cases.filter((c) => c.lang === lang && needsRouting(c.text, c.files ?? [])).length}/30`).join(" · ")}.
      </p>

      {sources.map(({ name, raws, offered, rows }) => {
        const times = timing((rows ?? []).filter((r) => !r.error).map((r) => r.ms));
        return (
          <section key={name}>
            <h2 style={{ fontSize: 16 }}>{name}</h2>
            {rows && (
              <p>
                {rows.length} casos · {rows.filter((r) => r.error).length} erros · tempo mediano {times.median ?? "-"} ms · p95{" "}
                {times.p95 ?? "-"} ms · custo US$ {rows.reduce((sum, r) => sum + (r.cost ?? 0), 0).toFixed(5)}
              </p>
            )}
            <table style={{ borderCollapse: "collapse", textAlign: "center" }}>
              <thead>
                <tr>
                  {["pergunta", "todos", ...LANGS, "sem resposta", "limiar atual", "conferência", "melhor limiar (ajuste)", "conferência com ele"].map((h) => (
                    <th key={h} style={{ padding: "2px 10px" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {EVAL_QUESTIONS.map((q) => {
                  // The local rule has no confidence to sweep and no complexity estimate.
                  if (!rows && q.id === "complexity") return null;
                  const all = score(q, cases, raws, q.threshold, offered);
                  const best = rows && q.threshold ? bestThreshold(q, tune, raws, offered) : null;
                  return (
                    <tr key={q.id} style={{ borderTop: "1px solid #ddd" }}>
                      <td>{q.label}</td>
                      <td>{pct(all)}</td>
                      {LANGS.map((lang) => (
                        <td key={lang}>{pct(score(q, cases.filter((c) => c.lang === lang), raws, q.threshold, offered))}</td>
                      ))}
                      <td>{all.unanswered}</td>
                      <td>{rows && q.threshold ? q.threshold : "-"}</td>
                      <td>{pct(score(q, check, raws, q.threshold, offered))}</td>
                      <td>{best ?? "-"}</td>
                      <td>{best === null ? "-" : pct(score(q, check, raws, best, offered))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
      <p>Skill: o Decisions recebe as {OFFERED.length - 1} skills do app.</p>

      <SearchEval />
      <CitationEval />
      <ColumnEval />

      <h2 style={{ fontSize: 16 }}>Casos e rótulos</h2>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            {["id", "uso", "pedido", "intenção", "skill", "compl.", "web", "Canvas"].map((h) => (
              <th key={h} align="left">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => (
            <tr key={c.id} style={{ borderTop: "1px solid #ddd", verticalAlign: "top" }}>
              <td>{c.id}</td>
              <td>{c.split === "tune" ? "ajuste" : "conferência"}</td>
              <td>
                {c.text}
                {c.files && <em> [{c.files.join(", ")}]</em>}
                {c.note && <small style={{ color: "#777" }}> ({c.note})</small>}
              </td>
              <td>{c.intent}</td>
              <td>{c.skill}</td>
              <td>{c.complexity}</td>
              <td>{yesNo(c.web)}</td>
              <td>{yesNo(c.canvas)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
