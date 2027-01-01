// Evaluation of the citation check (dev page /?eval=decisions). Pure: runs in Node.
import { claimKey } from "../lib/citationCheck.js";

/** Pairs per request, close to what one answer sends. */
const BATCH = 10;

/** Each case with the state `check` gave it: "confirmed", "notFound", "unchecked", or null when there is no answer. */
export async function runCitationEval(cases, check, onRows = () => {}) {
  const rows = [];
  for (let start = 0; start < cases.length; start += BATCH) {
    const batch = cases.slice(start, start + BATCH);
    const result = await check({
      text: batch.map((c, i) => `${c.claim} [${i + 1}].`).join("\n"),
      sources: batch.map((c, i) => ({ index: i + 1, uri: `https://eval.test/${c.id}`, excerpt: c.passage })),
    });
    for (const c of batch) {
      const state = result ? result.find((r) => r.claim === claimKey(c.claim))?.state ?? "unchecked" : null;
      rows.push({ ...c, state });
    }
    onRows([...rows]);
  }
  return rows;
}

export function summarizeCitationEval(rows) {
  const count = (filter) => rows.filter(filter).length;
  return {
    supported: count((r) => r.supported),
    unsupported: count((r) => !r.supported),
    falseAlarms: count((r) => r.supported && r.state === "notFound"),
    caught: count((r) => !r.supported && r.state === "notFound"),
    wronglyConfirmed: count((r) => !r.supported && r.state === "confirmed"),
    unchecked: count((r) => r.state === "unchecked"),
    unanswered: count((r) => r.state === null),
  };
}
