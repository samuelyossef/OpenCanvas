import { test } from "node:test";
import assert from "node:assert/strict";
import { coverageQuestions, coverageState, makeCoverageCheck, missingByRule } from "./deepResearchCoverage.js";

const subs = [
  { id: "q1", text: "Qual o prazo?", status: "done", findings: [{ key: "a", label: "A", text: "30 dias" }] },
  { id: "q2", text: "Quanto custa?", status: "done", findings: [{ key: "b", label: "B", text: "algo" }] },
];

test("regra simples: sem achado, a subpergunta falta", () => {
  assert.deepEqual(missingByRule([{ id: "q1", findings: [] }, { id: "q2", findings: [{ key: "x" }] }]), ["q1"]);
});

test("com resposta, a probabilidade abaixo de 0,5 marca a subpergunta como faltando", async () => {
  let sent;
  const check = makeCoverageCheck({
    call: async (args) => {
      sent = args;
      return { answers: { q1: { noul: 0.9 }, q2: { noul: 0.2 } } };
    },
  });
  assert.deepEqual(await check({ subquestions: subs }), ["q2"]);
  assert.equal(sent.task, "coverage");
  assert.equal(Object.keys(sent.questions).length, 2);
  assert.equal(sent.questions.q1.type, "noul");
});

test("sem resposta ou recusa, vale a regra, não um 'não'; erro de chave é repassado", async () => {
  const none = makeCoverageCheck({ call: async () => null });
  assert.deepEqual(await none({ subquestions: subs }), []);
  const refused = makeCoverageCheck({ call: async () => ({ answers: { q1: { type: "refusal" }, q2: { noul: 0.1 } } }) });
  assert.deepEqual(await refused({ subquestions: subs }), ["q2"]);

  const rejected = makeCoverageCheck({ call: async () => { const e = new Error("401"); e.status = 401; throw e; } });
  await assert.rejects(rejected({ subquestions: subs }), { status: 401 });
});

test("as perguntas de cobertura têm uma por subpergunta", () => {
  assert.deepEqual(Object.keys(coverageQuestions(subs)), ["q1", "q2"]);
});


test("o corte do texto avaliado deixa todas as subperguntas com seus achados", () => {
  const long = Array.from({ length: 5 }, (_, i) => ({
    id: `q${i + 1}`, text: `Pergunta ${i + 1}?`, findings: [{ key: "k", label: `Fonte ${i + 1}`, text: "x".repeat(6000) }],
  }));
  const state = coverageState(long);
  assert.ok(state.length <= 12000);
  for (const q of long) assert.ok(state.includes(`Subpergunta ${q.id}`) && state.includes(q.findings[0].label));
});
