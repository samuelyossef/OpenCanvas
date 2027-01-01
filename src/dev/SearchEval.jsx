// Search in long documents, inside the dev page /?eval=decisions. It sends only the documents of evals/search-docs,
// through the app's own ranking (active provider and key), after a click and a confirmation.
import { useState } from "react";
import casesFile from "../../evals/search-cases.json";
import { rankPassages } from "../services/passageRanking";
import { buildSearchIndexes, runSearchCase } from "../services/searchEval";

const { cases } = casesFile;
const docs = Object.fromEntries(
  Object.entries(import.meta.glob("../../evals/search-docs/*.md", { query: "?raw", import: "default", eager: true }))
    .map(([path, text]) => [path.split("/").pop(), text])
);

export function SearchEval() {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);

  async function run(useDecisions) {
    if (useDecisions && !window.confirm(`Fazer ${cases.length} chamadas ao provedor ativo, cobradas na sua chave? Estimativa: até US$ 0.03.`)) return;
    setBusy(true);
    setRows([]);
    setPaid(useDecisions);
    const indexes = await buildSearchIndexes(docs);
    for (const testCase of cases) {
      const result = await runSearchCase(indexes, testCase, useDecisions ? rankPassages : null);
      setRows((prev) => [...prev, { ...testCase, ...result }]);
    }
    setBusy(false);
  }

  const hits = (key) => `${rows.filter((row) => row[key]).length}/${rows.length}`;
  return (
    <section>
      <h2 style={{ fontSize: 16 }}>Busca em documentos longos ({cases.length} perguntas)</h2>
      <p>
        <button onClick={() => run(false)} disabled={busy} style={{ marginRight: 8 }}>Só palavras (grátis)</button>
        <button onClick={() => run(true)} disabled={busy}>Com Decisions</button>
      </p>
      {rows.length > 0 && (
        <p>
          Trecho certo entre os 6: palavras {hits("bm25")}
          {paid && ` · Decisions ${hits("ranked")} · sem resposta ${rows.filter((row) => row.ranked === null).length}`}
        </p>
      )}
      <ul>
        {rows.filter((row) => !row.bm25 || row.ranked === false).map((row) => (
          <li key={row.id}>
            {row.id} {row.question} (palavras: {row.bm25 ? "sim" : "não"}, Decisions: {row.ranked === null ? "-" : row.ranked ? "sim" : "não"})
          </li>
        ))}
      </ul>
    </section>
  );
}
