import test from "node:test";
import assert from "node:assert/strict";

import {
  decisionCandidates,
  isRetryableDecisionStatus,
  toDecisionsQuestions,
} from "./openrouterDecisions.js";

test("converts noul criteria from true_description/false_description to true/false", () => {
  const questions = toDecisionsQuestions({
    precisa_web: {
      type: "noul",
      instructions: "Precisa de dados atuais?",
      criteria: { true_description: "Sim, fatos recentes.", false_description: "Não, conhecimento geral." },
    },
    complexidade: { type: "score", criteria: ["Baixa", "Alta"] },
  });

  assert.deepEqual(questions.precisa_web.criteria, {
    true: "Sim, fatos recentes.",
    false: "Não, conhecimento geral.",
  });
  assert.deepEqual(questions.complexidade.criteria, ["Baixa", "Alta"]);
});

test("orders candidates: primary, fallbacks, no repeats and no empties", () => {
  assert.deepEqual(decisionCandidates("acme/principal", ["acme/reserva", "acme/principal", ""]), [
    "acme/principal",
    "acme/reserva",
  ]);
});

test("only tries the next model on retryable errors", () => {
  for (const status of [400, 402, 403, 404, 408, 409, 413, 422, 429, 500, 503]) {
    assert.equal(isRetryableDecisionStatus(status), true, `status ${status} deveria ser retentável`);
  }
  for (const status of [401, 418, 200, undefined]) {
    assert.equal(isRetryableDecisionStatus(status), false, `status ${status} não deveria ser retentável`);
  }
});
