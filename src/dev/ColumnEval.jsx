// Column filling, inside the dev page /?eval=decisions: one row per request against 10, on the invented rows of
// evals/column-cases.json, through the app's own Decisions call (active provider and key), after a confirmation.
import { useState } from "react";
import casesFile from "../../evals/column-cases.json";
import { runColumnEval, summarizeColumnEval } from "../services/columnEval";
import { decide } from "../services/decisions";

const { sets } = casesFile;
const rowCount = sets.reduce((n, set) => n + set.rows.length, 0);
const GROUPS = [1, 10];
const calls = GROUPS.reduce((n, size) => n + sets.reduce((m, set) => m + Math.ceil(set.rows.length / size), 0), 0);

async function ask(args) {
  const result = await decide({ task: "column", ...args });
  if (!result) throw new Error("o provedor não respondeu");
  return result;
}

export function ColumnEval() {
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    if (!window.confirm(`Fazer ${calls} chamadas ao provedor ativo, cobradas na sua chave? Estimativa: até US$ 0.01.`)) return;
    setBusy(true);
    setResults([]);
    setError("");
    try {
      for (const size of GROUPS) {
        const rows = await runColumnEval(sets, ask, size);
        setResults((list) => [...list, { size, rows }]);
      }
    } catch (err) {
      setError(err?.message || "erro");
    }
    setBusy(false);
  }

  return (
    <section>
      <h2 style={{ fontSize: 16 }}>Preencher coluna ({rowCount} linhas)</h2>
      <p>
        <button onClick={run} disabled={busy}>Comparar 1 e 10 por pedido</button> {error}
      </p>
      {results.map(({ size, rows }) => {
        const s = summarizeColumnEval(rows);
        return (
          <p key={size}>
            {size} por pedido: acerto {s.correct}/{s.total} · nas células escritas {s.sureCorrect}/{s.sure} · em branco {s.blank}
            {" "}· erradas: {rows.filter((r) => !r.correct).map((r) => r.id).join(", ") || "nenhuma"}
          </p>
        );
      })}
    </section>
  );
}
