import test from "node:test";
import assert from "node:assert/strict";
import { readChoice, readNoul, readScore, readExtract } from "./decisionAnswers.js";

test("recusa, ausência e tipo errado são 'não respondido', não 'não'", () => {
  for (const answer of [undefined, null, {}, { type: "refusal" }, { type: "score", noul: 0.9 }, { noul: "0.9" }]) {
    assert.equal(readNoul(answer), null);
  }
  assert.equal(readChoice({ type: "refusal" }), null);
  assert.equal(readChoice({ choice: "" }), null);
  assert.equal(readScore({ type: "refusal" }), null);
  assert.equal(readScore({}), null);
});

test("lê a resposta e, sem confidence, calcula pelas probabilidades", () => {
  assert.equal(readNoul({ type: "noul", noul: 0 }), 0);
  assert.deepEqual(readChoice({ choice: "b", probabilities: { a: 0.3, b: 0.7 } }), { choice: "b", confidence: 0.7 });
  assert.deepEqual(readChoice({ type: "choice", choice: "a", confidence: 0.4, probabilities: { a: 0.9 } }), { choice: "a", confidence: 0.4 });
  assert.deepEqual(readScore({ score: 1.84, probabilities: { 1: 0.15, 2: 0.85 } }), { score: 1.84, confidence: 0.85 });
  assert.deepEqual(readScore({ score: 2 }), { score: 2, confidence: null });
});

// Gemini Decision 2 reports a spread-aware confidence for scores. The 0.65 cut was made for the top-level probability.
test("na nota, a confiança é a probabilidade do nível mais provável nos dois modelos", () => {
  const answer = { type: "score", score: 1.12, confidence: 0.73, probabilities: { 0: 0.03, 1: 0.83, 2: 0.15 } };
  assert.deepEqual(readScore(answer), { score: 1.12, confidence: 0.83 });
  assert.deepEqual(readScore({ score: 2, confidence: 0.4 }), { score: 2, confidence: 0.4 });
});

test("extração: valor nulo é \"não está no documento\"; tipo errado é sem resposta", () => {
  assert.deepEqual(readExtract({ type: "extract_text", value: null, p_null: 0.9 }, "text"), { value: null, confidence: null, span: null });
  assert.deepEqual(readExtract({ type: "extract_number", value: 0, confidence: 0.8, span: [1, 2] }, "number"), { value: 0, confidence: 0.8, span: [1, 2] });
  assert.equal(readExtract({ type: "extract_text", value: "a" }, "number"), null);
  assert.equal(readExtract({ type: "extract_text" }, "text"), null);
  assert.equal(readExtract(undefined, "text"), null);
});
