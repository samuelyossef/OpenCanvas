import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCallCounter, offlineModeReport, scoreRun, summarize, EVAL_MODEL } from "./deepResearchEval.js";
import { readFileSync } from "node:fs";

test("o contador conta cada chamada de texto e repassa a resposta", async () => {
  const counter = makeCallCounter(async ({ prompt }) => ({ text: `ok ${prompt}` }));
  const a = await counter.callText({ prompt: "x" });
  await counter.callText({ prompt: "y" });
  assert.equal(a.text, "ok x");
  assert.equal(counter.count(), 2);
});

test("a checagem automática conta citações, fontes, domínios e modo", () => {
  const row = scoreRun({
    expectedMode: "compare",
    calls: 5,
    result: {
      text: "Vite é rápido [1]. Webpack é antigo [2][3] e [9].",
      researchMode: "compare",
      invalidCitations: [9],
      sources: [
        { index: 1, domain: "vitejs.dev" },
        { index: 2, domain: "webpack.js.org" },
        { index: 3, domain: "webpack.js.org" },
      ],
    },
  });
  assert.equal(row.modeMatch, true);
  assert.equal(row.citations, 4);
  assert.equal(row.invalidCitations, 1);
  assert.equal(row.domains, 2);
  assert.equal(row.withinCap, true);
  assert.equal(row.cap, 7);
});

test("uma chamada acima do teto aparece como fora do teto, e erro conta como falha", () => {
  const over = scoreRun({ expectedMode: "simple", calls: 4, result: { text: "x", researchMode: "simple", sources: [] } });
  assert.equal(over.withinCap, false);
  const failed = scoreRun({ expectedMode: "broad", calls: 1, error: new Error("falhou") });
  assert.equal(failed.failed, true);
  assert.equal(failed.modeMatch, false);
});

test("o resumo soma acertos de modo, teto, citações inválidas e chamadas", () => {
  const rows = [
    scoreRun({ expectedMode: "simple", calls: 1, result: { text: "a", researchMode: "simple", sources: [] } }),
    scoreRun({ expectedMode: "broad", calls: 2, error: new Error("x") }),
    scoreRun({ expectedMode: "compare", calls: 6, result: { text: "b", researchMode: "broad", invalidCitations: [4], sources: [] } }),
  ];
  const s = summarize(rows);
  assert.equal(s.total, 3);
  assert.equal(s.failed, 1);
  assert.equal(s.modeMatches, 1);
  assert.equal(s.invalidCitations, 1);
  assert.equal(s.calls, 9);
  assert.equal(s.withinCap, 2);
  assert.equal(EVAL_MODEL, "deepseek/deepseek-v4.1-flash-1214");
});

test("checagem sem modelo: a regra local acerta as perguntas simples e de comparação do arquivo", () => {
  const file = JSON.parse(readFileSync(new URL("../../evals/deep-research-questions.json", import.meta.url), "utf8"));
  const report = offlineModeReport(file.questions);
  assert.equal(report.total, 20);
  const wrongSimple = report.mismatches.filter((r) => r.expected === "simple");
  const wrongCompare = report.mismatches.filter((r) => r.expected === "compare");
  assert.deepEqual(wrongSimple, [], "perguntas simples não podem virar comparação");
  assert.deepEqual(wrongCompare, [], "perguntas de comparação precisam de palavra de comparação");
  // Só as amplas podem ficar de fora: a regra local não tem o modo "broad".
  assert.ok(report.mismatches.every((r) => r.expected === "broad"));
});
