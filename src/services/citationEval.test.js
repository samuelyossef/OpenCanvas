import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runCitationEval, summarizeCitationEval } from "./citationEval.js";
import { citationGroups, claimKey } from "../lib/citationCheck.js";

const { cases } = JSON.parse(readFileSync(new URL("../../evals/citation-cases.json", import.meta.url), "utf8"));

test("os 50 casos viram um par cada, com a frase inteira", () => {
  assert.equal(cases.length, 50);
  assert.ok(cases.filter((c) => c.supported).length >= 25);
  assert.ok(cases.filter((c) => !c.supported).length >= 20);
  for (const c of cases) {
    const [group, ...rest] = citationGroups(`${c.claim} [1].`, [{ index: 1, uri: "https://a.com", excerpt: c.passage }]);
    assert.equal(rest.length, 0, c.id);
    assert.equal(group.key, claimKey(c.claim), c.id);
  }
});

test("a avaliação pergunta em lotes e conta os falsos alarmes", async () => {
  const batches = [];
  // Answers "not found" for every pair of odd index, as the app's check would.
  const check = async ({ text, sources }) => {
    batches.push(sources.length);
    return citationGroups(text, sources).map((g, i) => ({ claim: g.key, sources: g.sources, state: i % 2 ? "notFound" : "confirmed" }));
  };
  const rows = await runCitationEval(cases, check);
  assert.deepEqual(batches, [10, 10, 10, 10, 10]);
  assert.equal(rows.length, 50);
  const summary = summarizeCitationEval(rows);
  assert.equal(summary.falseAlarms, rows.filter((r) => r.supported && r.state === "notFound").length);
  assert.equal(summary.supported + summary.unsupported, 50);
  const silent = summarizeCitationEval(await runCitationEval(cases, async () => null));
  assert.equal(silent.unanswered, 50);
  assert.equal(silent.falseAlarms, 0);
});
