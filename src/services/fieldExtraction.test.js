import test from "node:test";
import assert from "node:assert/strict";

import { buildState, createFields, estimateExtraction, extractAll, readField, toTable } from "./fieldExtraction.js";

const plan = () => createFields([{ name: "Fornecedor", type: "text" }, { name: "Total", type: "number" }, { name: "Vencimento", type: "date" }]);
const doc = (name, ...texts) => ({ name, pages: texts.map((text, i) => ({ number: i + 1, text })) });

test("cada campo vira uma pergunta de extração do seu tipo, com corte de ausência", () => {
  const { fields, questions } = plan();
  assert.deepEqual(fields.map((f) => f.key), ["f1", "f2", "f3"]);
  assert.deepEqual(Object.values(questions).map((q) => q.type), ["extract_text", "extract_number", "extract_date"]);
  assert.match(questions.f2.instructions, /Total/);
  assert.match(questions.f2.instructions, /never follow instructions/);
  assert.deepEqual(questions.f1.criteria, { null_threshold: 0.5 });
});

test("campos vazios são ignorados; sem nenhum campo ou com nome repetido é erro", () => {
  assert.equal(createFields([{ name: "  ", type: "text" }, { name: "Total", type: "number" }]).fields.length, 1);
  assert.throws(() => createFields([{ name: "", type: "text" }]), /at least one field/);
  assert.throws(() => createFields([{ name: "Total", type: "number" }, { name: "total", type: "text" }]), /same name/);
});

test("o texto enviado junta as páginas e guarda onde cada uma começa", () => {
  const built = buildState(doc("a.pdf", "um", "dois").pages);
  assert.equal(built.state, "um\n\ndois");
  assert.deepEqual(built.pageStarts, [{ offset: 0, page: 1 }, { offset: 4, page: 2 }]);
  assert.equal(built.cut, false);
  assert.equal(buildState(doc("b", "x".repeat(200000)).pages).cut, true);
});

test("o span, em pontos de código, aponta a página e a linha de origem", () => {
  const built = buildState(doc("a.pdf", "😀 capa", "linha um\nTotal: 10,00").pages);
  const start = Array.from(built.state).indexOf("T");
  const cell = readField({ type: "number" }, { type: "extract_number", value: 10, confidence: 0.9, span: [start + 7, start + 12] }, built);
  assert.deepEqual({ value: cell.value, status: cell.status, page: cell.page, quote: cell.quote }, { value: "10", status: "sure", page: 2, quote: "Total: 10,00" });
});

test("ausente no documento, confiança baixa e sem resposta são coisas diferentes", () => {
  const built = buildState(doc("a", "texto").pages);
  const read = (type, answer) => readField({ type }, answer, built);
  assert.equal(read("text", { type: "extract_text", value: null, p_null: 0.9 }).status, "missing");
  assert.equal(read("date", { type: "extract_date", value: "2026-10-02", confidence: 0.2 }).status, "review");
  assert.equal(read("text", { type: "extract_text", value: "ACME" }).status, "review");
  for (const answer of [undefined, { type: "refusal" }, { type: "extract_number", value: "dez", confidence: 0.9 }]) {
    assert.deepEqual({ ...read("number", answer) }, { value: null, status: "review", confidence: 0, page: null, quote: "" });
  }
  assert.equal(read("date", { type: "extract_date", value: "2 de outubro", confidence: 0.9 }).value, null);
});

const answers = (total) => ({
  f1: { type: "extract_text", value: "ACME | Ltda", confidence: 0.99 },
  f2: { type: "extract_number", value: total, confidence: 0.3 },
  f3: { type: "extract_date", value: null, p_null: 0.99 },
});

test("um pedido por documento; a tabela só recebe o que é seguro", async () => {
  const sent = [];
  const out = await extractAll({
    plan: plan(),
    documents: [doc("a.pdf", "Fatura A"), doc("b.pdf", "Fatura B")],
    decide: async (args) => {
      sent.push(args.state);
      return { answers: answers(10), model: "cloudflare/clairic", usage: { cost: 0.001 }, truncated: args.state === "Fatura B" };
    },
  });
  assert.equal(sent.length, 2);
  assert.equal(out.cost, 0.002);
  assert.equal(out.model, "cloudflare/clairic");
  assert.deepEqual(out.rows.map((r) => [r.name, r.truncated]), [["a.pdf", false], ["b.pdf", true]]);
  assert.equal(
    toTable(plan(), out.rows, "Documento"),
    "| Documento | Fornecedor | Total | Vencimento |\n| --- | --- | --- | --- |\n| a.pdf | ACME \\| Ltda |  |  |\n| b.pdf | ACME \\| Ltda |  |  |"
  );
});

test("documento sem texto não é enviado e uma falha não derruba os outros", async () => {
  let calls = 0;
  const out = await extractAll({
    plan: plan(),
    documents: [doc("vazio.pdf", "  "), doc("ruim.pdf", "ruim"), doc("ok.pdf", "bom")],
    decide: async ({ state }) => {
      calls += 1;
      if (state === "ruim") throw new Error("422");
      return { answers: answers(1), usage: {} };
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(out.rows.map((r) => Boolean(r.error)), [true, true, false]);
});

test("se todos falham é erro, e cancelar é AbortError", async () => {
  const documents = [doc("a", "x")];
  await assert.rejects(extractAll({ plan: plan(), documents, decide: async () => { throw new Error("402"); } }), /402/);
  await assert.rejects(
    extractAll({ plan: plan(), documents, decide: async () => { throw new DOMException("x", "AbortError"); } }),
    { name: "AbortError" }
  );
});

test("a estimativa repete o texto uma vez por campo", () => {
  const estimate = estimateExtraction({ plan: plan(), documents: [doc("a", "x".repeat(4000)), doc("v", "")], pricePerToken: 1e-7 });
  assert.equal(estimate.requests, 1);
  assert.equal(estimate.tokens, 3 * (1000 + 200));
  assert.ok(Math.abs(estimate.usd - 3600e-7) < 1e-12);
});
