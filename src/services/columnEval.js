// Evaluation of column filling (dev page /?eval=decisions): one row per request against several. Pure: runs in Node.
import { t } from "../i18n/index.js";
import { createPlan, fillRows } from "./columnFill.js";

const matches = (type, value, expected) =>
  type === "score" ? Math.round(Number(value)) === expected : value === (type === "yesno" ? t(expected ? "fill.yes" : "fill.no") : expected);

export async function runColumnEval(sets, decide, perRequest, signal) {
  const rows = [];
  for (const set of sets) {
    const plan = createPlan(set.rule, set.type);
    const { cells } = await fillRows({ plan, headers: set.headers, rows: set.rows.map((r) => r.cells), perRequest, decide, signal });
    cells.forEach((cell, i) => {
      const { expected } = set.rows[i];
      rows.push({ id: `${set.id}-${i + 1}`, expected, ...cell, correct: matches(set.type, cell.value, expected) });
    });
  }
  return rows;
}

export function summarizeColumnEval(rows) {
  const sure = rows.filter((r) => r.verdict === "confiável");
  return {
    total: rows.length,
    correct: rows.filter((r) => r.correct).length,
    sure: sure.length,
    sureCorrect: sure.filter((r) => r.correct).length,
    blank: rows.length - sure.length,
  };
}
