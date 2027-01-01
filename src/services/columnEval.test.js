import test from "node:test";
import assert from "node:assert/strict";

import cases from "../../evals/column-cases.json" with { type: "json" };
import { runColumnEval, summarizeColumnEval } from "./columnEval.js";

test("os casos têm rótulos que a regra de cada conjunto pode produzir", () => {
  assert.ok(cases.sets.length >= 3);
  for (const set of cases.sets) {
    assert.ok(set.rows.length >= 12);
    for (const row of set.rows) {
      assert.equal(row.cells.length, set.headers.length);
      if (set.type === "yesno") assert.equal(typeof row.expected, "boolean");
      else if (set.type === "score") assert.ok(Number.isInteger(row.expected) && row.expected >= 1);
      else assert.ok(set.rule.includes(row.expected));
    }
  }
});

test("conta acerto no total, nas células que seriam escritas e as em branco", async () => {
  const sets = [
    { id: "a", rule: "X: alto/baixo", type: "choice", headers: ["t"], rows: [{ cells: ["1"], expected: "alto" }, { cells: ["2"], expected: "alto" }] },
    { id: "b", rule: "Y?", type: "yesno", headers: ["t"], rows: [{ cells: ["3"], expected: false }] },
    { id: "c", rule: "Z: um/dois/três", type: "score", headers: ["t"], rows: [{ cells: ["4"], expected: 3 }] },
  ];
  const decide = async ({ state, questions }) => {
    const { type } = Object.values(questions)[0];
    const answer = type === "noul" ? { noul: 0.05 } : type === "score" ? { score: 1.8 } : { choice: "opt_0", confidence: state.includes("1") ? 0.9 : 0.2 };
    return { answers: { value: answer } };
  };
  const rows = await runColumnEval(sets, decide, 1);
  assert.equal(rows.length, 4);
  // The score without probabilities or confidence is left to a person.
  assert.deepEqual(summarizeColumnEval(rows), { total: 4, correct: 4, sure: 2, sureCorrect: 2, blank: 2 });
});
