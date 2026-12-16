import test from "node:test";
import assert from "node:assert/strict";

import { addColumn, createPlan, evaluateCell, findTable, parseRule, verdictFor } from "./columnFill.js";

const TABLE = ["Texto antes", "", "| Chamado | Descrição |", "|---|---|", "| 1 | Sistema caiu |", "| 2 | Dúvida de cor |", "", "Texto depois"].join("\n");

test("splits the column name and options from the rule", () => {
  assert.deepEqual(parseRule("Urgência: Baixa/Média/Alta"), {
    columnName: "Urgência",
    labels: ["Baixa", "Média", "Alta"],
  });
});

test("createPlan requires at least two options", () => {
  assert.throws(() => createPlan("Urgência"), /pelo menos duas opções/);
  assert.throws(() => createPlan("Urgência: Única"), /pelo menos duas opções/);
});

test("createPlan builds a choice question with neutral keys mapped to the labels", () => {
  const plan = createPlan("Urgência: Baixa/Alta");
  assert.equal(plan.columnName, "Urgência");
  assert.deepEqual(plan.options, { opt_0: "Baixa", opt_1: "Alta" });
  assert.equal(plan.questions.value.type, "choice");
  assert.deepEqual(Object.keys(plan.questions.value.criteria), ["opt_0", "opt_1"]);
});

test("verdictFor flags low confidence as needing a human", () => {
  assert.equal(verdictFor(0.9), "confiável");
  assert.equal(verdictFor(0.5), "confiável");
  assert.equal(verdictFor(0.49), "precisa de humano");
});

test("evaluateCell translates the choice to the label and applies the threshold", async () => {
  const plan = createPlan("Urgência: Baixa/Alta");
  const seen = [];
  const decide = async (args) => {
    seen.push(args);
    return { model: "acme/decisions", answers: { value: { choice: "opt_1", confidence: 0.8 } } };
  };
  const result = await evaluateCell({ state: "Sistema caiu", plan, decide });
  assert.deepEqual(result, { value: "Alta", confidence: 0.8, verdict: "confiável", model: "acme/decisions" });
  assert.equal(seen[0].state, "Sistema caiu");
  assert.equal(seen[0].questions, plan.questions);
});

test("evaluateCell flags an answer without a choice as needing a human", async () => {
  const plan = createPlan("Urgência: Baixa/Alta");
  const decide = async () => ({ model: "m", answers: {} });
  const result = await evaluateCell({ state: "x", plan, decide });
  assert.equal(result.value, "Não classificado");
  assert.equal(result.verdict, "precisa de humano");
});

test("evaluateCell passes cancellation through and wraps other failures", async () => {
  const plan = createPlan("Urgência: Baixa/Alta");
  const abort = Object.assign(new Error("cancelado"), { name: "AbortError" });
  await assert.rejects(
    evaluateCell({ state: "x", plan, decide: async () => { throw abort; } }),
    (err) => err === abort
  );
  await assert.rejects(
    evaluateCell({ state: "x", plan, decide: async () => { throw new Error("HTTP 500"); } }),
    /Falha na avaliação: HTTP 500/
  );
});

test("findTable reads the header and data rows without the separator", () => {
  const table = findTable(TABLE);
  assert.deepEqual(table.headers, ["Chamado", "Descrição"]);
  assert.deepEqual(table.rows, [
    ["1", "Sistema caiu"],
    ["2", "Dúvida de cor"],
  ]);
});

test("addColumn appends the column and preserves text outside the table", () => {
  const next = addColumn(TABLE, "Urgência", ["Alta", "Baixa"]);
  assert.equal(
    next,
    [
      "Texto antes",
      "",
      "| Chamado | Descrição | Urgência |",
      "| --- | --- | --- |",
      "| 1 | Sistema caiu | Alta |",
      "| 2 | Dúvida de cor | Baixa |",
      "",
      "Texto depois",
    ].join("\n")
  );
});

test("addColumn overwrites an existing column instead of duplicating it", () => {
  const once = addColumn(TABLE, "Urgência", ["Alta", "Baixa"]);
  const twice = addColumn(once, "Urgência", ["Baixa", "Alta"]);
  assert.equal(twice.split("\n")[2], "| Chamado | Descrição | Urgência |");
  assert.equal(twice.split("\n")[4], "| 1 | Sistema caiu | Baixa |");
  assert.equal(twice.split("\n")[5], "| 2 | Dúvida de cor | Alta |");
});

test("addColumn escapes vertical bars in values", () => {
  const next = addColumn(TABLE, "Nota", ["a|b", "c"]);
  assert.ok(next.includes("| 1 | Sistema caiu | a\\|b |"));
});

test("addColumn fails when there is no table", () => {
  assert.throws(() => addColumn("só texto", "X", []), /Não encontrei uma tabela/);
});
