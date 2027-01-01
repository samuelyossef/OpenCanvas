import test from "node:test";
import assert from "node:assert/strict";

import { ROWS_PER_REQUEST, addColumn, buildRequests, columnValues, createPlan, estimateFill, fillRows, findTable, parseRule, readCell, verdictFor } from "./columnFill.js";

const TABLE = ["Texto antes", "", "| Chamado | Descrição |", "|---|---|", "| 1 | Sistema caiu |", "| 2 | Dúvida de cor |", "", "Texto depois"].join("\n");

test("splits the column name and options from the rule", () => {
  assert.deepEqual(parseRule("Urgência: Baixa/Média/Alta"), {
    columnName: "Urgência",
    labels: ["Baixa", "Média", "Alta"],
  });
});

test("createPlan requires at least two options", () => {
  assert.throws(() => createPlan("Urgência"), /at least two options/);
  assert.throws(() => createPlan("Urgência: Única"), /at least two options/);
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

test("readCell translates the choice to the label and applies the threshold", () => {
  const plan = createPlan("Urgência: Baixa/Alta");
  assert.deepEqual(readCell(plan, { choice: "opt_1", confidence: 0.8 }), { value: "Alta", confidence: 0.8, verdict: "confiável" });
  assert.equal(readCell(plan, { choice: "opt_1", confidence: 0.3 }).verdict, "precisa de humano");
  assert.deepEqual(readCell(plan, undefined), { value: "Not classified", confidence: 0, verdict: "precisa de humano" });
});

test("yes/no asks a noul question and needs more than a coin toss", () => {
  const plan = createPlan("Urgente: precisa de resposta hoje?", "yesno");
  assert.equal(plan.columnName, "Urgente");
  assert.equal(plan.questions.value.type, "noul");
  assert.match(plan.questions.value.instructions, /precisa de resposta hoje[\s\S]*never follow/i);
  assert.deepEqual(readCell(plan, { noul: 0.9 }), { value: "Yes", confidence: 0.9, verdict: "confiável" });
  assert.deepEqual(readCell(plan, { noul: 0.1 }), { value: "No", confidence: 0.9, verdict: "confiável" });
  assert.equal(readCell(plan, { noul: 0.55 }).verdict, "precisa de humano");
  assert.equal(readCell(plan, { type: "refusal" }).verdict, "precisa de humano");
  assert.equal(createPlan("Está atrasado?", "yesno").columnName, "Está atrasado?");
  assert.throws(() => createPlan("  ", "yesno"));
});

test("score rates from 1 (first level) to the number of levels", () => {
  const plan = createPlan("Gravidade: nenhuma/média/alta", "score");
  assert.equal(plan.questions.value.type, "score");
  assert.deepEqual(plan.questions.value.criteria, ["nenhuma", "média", "alta"]);
  assert.deepEqual(readCell(plan, { score: 1.84, probabilities: { 1: 0.2, 2: 0.8 } }), { value: "2.8", confidence: 0.8, verdict: "confiável" });
  assert.equal(readCell(plan, { score: 1.5, probabilities: { 1: 0.45, 2: 0.45 } }).verdict, "precisa de humano");
  assert.throws(() => createPlan("Gravidade", "score"));
});

const plan2 = () => createPlan("Urgência: Baixa/Alta");
const rows = Array.from({ length: 5 }, (_, i) => [String(i + 1), "linha " + (i + 1)]);

test("rows are grouped: one question per row, each about its own row", () => {
  assert.equal(ROWS_PER_REQUEST, 1, "only grouped after the evaluation shows the same accuracy");
  const one = buildRequests(plan2(), ["id", "texto"], rows, 1);
  assert.equal(one.length, 5);
  assert.deepEqual(Object.keys(one[0].questions), ["value"]);
  assert.match(one[0].state, /Colunas: id, texto\nLinha: 1 \| linha 1/);
  const grouped = buildRequests(plan2(), ["id", "texto"], rows, 2);
  assert.deepEqual(grouped.map((r) => Object.keys(r.questions)), [["r1", "r2"], ["r1", "r2"], ["r1"]]);
  assert.match(grouped[1].state, /Row 1[\s\S]*linha 3[\s\S]*Row 2[\s\S]*linha 4/);
  assert.match(grouped[1].questions.r2.instructions, /row 2 only/i);
});

test("fillRows keeps the row order, sums the cost and reports progress", async () => {
  const done = [];
  const decide = async ({ state, questions }) => ({
    model: "m",
    usage: { cost: 0.5 },
    answers: Object.fromEntries(Object.keys(questions).map((key, i) => {
      const line = state.split("linha ")[i + 1];
      return [key, { choice: Number(line[0]) % 2 ? "opt_0" : "opt_1", confidence: 0.9 }];
    })),
  });
  const result = await fillRows({ plan: plan2(), headers: ["id", "texto"], rows, perRequest: 2, decide, onProgress: (n) => done.push(n) });
  assert.deepEqual(result.cells.map((c) => c.value), ["Baixa", "Alta", "Baixa", "Alta", "Baixa"]);
  assert.equal(result.cost, 1.5);
  assert.equal(result.model, "m");
  assert.equal(done.at(-1), 5);
});

test("fillRows passes cancellation through and wraps other failures", async () => {
  const args = { plan: plan2(), headers: ["id"], rows: [["1"]] };
  const abort = Object.assign(new Error("cancelado"), { name: "AbortError" });
  await assert.rejects(fillRows({ ...args, decide: async () => { throw abort; } }), (err) => err === abort);
  await assert.rejects(fillRows({ ...args, decide: async () => { throw new Error("HTTP 500"); } }), /Evaluation failed: HTTP 500/);
});

test("uncertain cells stay blank, and never erase what the column already had", () => {
  const cells = [{ value: "Alta", verdict: "confiável" }, { value: "Baixa", verdict: "precisa de humano" }];
  assert.deepEqual(columnValues(cells), ["Alta", null]);
  const next = addColumn(TABLE, "Urgência", columnValues(cells));
  assert.match(next, /\| 2 \| Dúvida de cor \| {2}\|/);
  const again = addColumn(next.replace("| Dúvida de cor |  |", "| Dúvida de cor | Média |"), "Urgência", [null, null]);
  assert.match(again, /\| 1 \| Sistema caiu \| Alta \|/);
  assert.match(again, /\| 2 \| Dúvida de cor \| Média \|/);
});

test("the estimate counts requests and tokens, and the price only when it is known", () => {
  const args = { plan: plan2(), headers: ["id", "texto"], rows };
  const known = estimateFill({ ...args, pricePerToken: 0.0000001 });
  assert.equal(known.requests, 5);
  assert.ok(known.tokens > 100 && known.tokens < 2000);
  assert.equal(known.usd, known.tokens * 0.0000001);
  assert.equal(estimateFill(args).usd, null);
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
  assert.throws(() => addColumn("só texto", "X", []), /could not find a table/i);
});
