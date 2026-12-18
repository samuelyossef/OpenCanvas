import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXTRA_WORKERS,
  clampSubquestions,
  createPlan,
  extraWorkerAllowance,
  hardCap,
  parsePlan,
  parsePlannerOutput,
  serializePlan,
  spendGenerative,
} from "./deepResearchPlan.js";

test("subperguntas são limpas, sem repetição e limitadas pelo modo", () => {
  const list = ["  Qual o prazo? ", "qual o prazo?", "", "Quanto custa?", "Quem fabrica?", "Onde fica?", "Mais uma?"];
  assert.deepEqual(clampSubquestions(list, "compare"), ["Qual o prazo?", "Quanto custa?", "Quem fabrica?"]);
  assert.equal(clampSubquestions(list, "simple").length, 0);
});

test("o orçamento para no teto e não deixa passar", () => {
  let plan = createPlan({ question: "x", mode: "compare", subquestions: ["a"] });
  for (let i = 0; i < hardCap("compare"); i += 1) plan = spendGenerative(plan);
  assert.throws(() => spendGenerative(plan), /Limite de chamadas/);
});

test("a rodada extra cabe no teto e deixa uma chamada para a síntese", () => {
  let plan = createPlan({ question: "x", mode: "broad", subquestions: ["a", "b", "c", "d", "e"] });
  plan = spendGenerative(plan); // planner
  for (let i = 0; i < 5; i += 1) plan = spendGenerative(plan); // workers
  assert.equal(extraWorkerAllowance(plan), EXTRA_WORKERS);
  // Depois das 2 extras, sobra uma chamada para a síntese e ninguém passa do teto.
  plan = { ...plan, usage: { ...plan.usage, generative: plan.usage.generative + EXTRA_WORKERS } };
  assert.equal(extraWorkerAllowance(plan), 0);
});

test("o plano sobrevive a serialização e corrupção vira null", () => {
  const plan = createPlan({ question: "pergunta", mode: "simple", subquestions: [] });
  assert.deepEqual(parsePlan(serializePlan(plan)), plan);
  assert.equal(parsePlan("{não é json"), null);
  assert.equal(parsePlan({ version: 1, mode: "broad", question: "x", usage: { generative: 0 }, subquestions: [{ id: "q1" }] }), null);
});

test("o texto do planejador vira a lista de subperguntas", () => {
  assert.deepEqual(parsePlannerOutput('Plano:\n{"subquestions": ["a", "b"]}'), ["a", "b"]);
  assert.equal(parsePlannerOutput("sem json"), null);
  assert.equal(parsePlannerOutput('{"outra": 1}'), null);
});
