// Citation check, inside the dev page /?eval=decisions. It sends only the invented pairs of
// evals/citation-cases.json, through the app's own check (active provider and key), after a click and a confirmation.
import { useState } from "react";
import casesFile from "../../evals/citation-cases.json";
import { checkCitations } from "../services/citationChecking";
import { runCitationEval, summarizeCitationEval } from "../services/citationEval";

const { cases } = casesFile;

export function CitationEval() {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    if (!window.confirm("Fazer 5 chamadas ao provedor ativo, cobradas na sua chave? Estimativa: até US$ 0.01.")) return;
    setBusy(true);
    setRows([]);
    setError("");
    try {
      await runCitationEval(cases, checkCitations, setRows);
    } catch (err) {
      setError(err?.message || "erro");
    }
    setBusy(false);
  }

  const s = summarizeCitationEval(rows);
  return (
    <section>
      <h2 style={{ fontSize: 16 }}>Conferência de citações ({cases.length} pares)</h2>
      <p>
        <button onClick={run} disabled={busy}>Com Decisions</button> {error}
      </p>
      {rows.length > 0 && (
        <p>
          Falsos alarmes: {s.falseAlarms}/{s.supported} (meta: no máximo 5%) · frases sem apoio apontadas: {s.caught}/{s.unsupported}
          {" "}· confirmadas sem apoio: {s.wronglyConfirmed} · não avaliadas: {s.unchecked} · sem resposta: {s.unanswered}
        </p>
      )}
      <ul>
        {rows.filter((r) => (r.supported ? r.state === "notFound" : r.state === "confirmed")).map((r) => (
          <li key={r.id}>{r.id} ({r.supported ? "falso alarme" : "confirmada sem apoio"}) {r.claim}</li>
        ))}
      </ul>
    </section>
  );
}
