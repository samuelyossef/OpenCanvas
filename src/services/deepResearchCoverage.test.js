import { test } from "node:test";
import assert from "node:assert/strict";
import { COVERAGE_MODEL, coverageQuestions, makeCoverageCheck, missingByRule } from "./deepResearchCoverage.js";

const subs = [
  { id: "q1", text: "Qual o prazo?", status: "done", findings: [{ key: "a", label: "A", text: "30 dias" }] },
  { id: "q2", text: "Quanto custa?", status: "done", findings: [{ key: "b", label: "B", text: "algo" }] },
];

test("regra simples: sem achado, a subpergunta falta", () => {
  assert.deepEqual(missingByRule([{ id: "q1", findings: [] }, { id: "q2", findings: [{ key: "x" }] }]), ["q1"]);
});

test("sem chave OpenRouter, usa só a regra", async () => {
  const check = makeCoverageCheck({ hasOpenRouterKey: false, call: async () => { throw new Error("não devia chamar"); } });
  assert.deepEqual(await check({ subquestions: subs }), []);
});

test("com chave, a probabilidade abaixo de 0,5 marca a subpergunta como faltando", async () => {
  let sent;
  const check = makeCoverageCheck({
    hasOpenRouterKey: true,
    call: async (args) => {
      sent = args;
      return { answers: { q1: { noul: 0.9 }, q2: { noul: 0.2 } } };
    },
  });
  assert.deepEqual(await check({ subquestions: subs }), ["q2"]);
  assert.equal(sent.model, COVERAGE_MODEL);
  assert.equal(Object.keys(sent.questions).length, 2);
  assert.equal(sent.questions.q1.type, "noul");
  assert.equal(sent.questions.q1.criteria.true, "Há fatos concretos na pesquisa que respondem à subpergunta.");
});

test("erro do modelo cai na regra; chave recusada (401) é repassada", async () => {
  const fallback = makeCoverageCheck({ hasOpenRouterKey: true, call: async () => { throw new Error("rede"); } });
  assert.deepEqual(await fallback({ subquestions: [{ id: "q9", findings: [] }] }), ["q9"]);

  const rejected = makeCoverageCheck({ hasOpenRouterKey: true, call: async () => { const e = new Error("401"); e.status = 401; throw e; } });
  await assert.rejects(rejected({ subquestions: subs }), { status: 401 });
});

test("as perguntas de cobertura têm uma por subpergunta", () => {
  assert.deepEqual(Object.keys(coverageQuestions(subs)), ["q1", "q2"]);
});
