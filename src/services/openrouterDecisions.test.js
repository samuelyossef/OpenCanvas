import test from "node:test";
import assert from "node:assert/strict";

import {
  decisionCandidates,
  isRetryableDecisionStatus,
  toDecisionsQuestions,
  toDecisionsState,
} from "./openrouterDecisions.js";

const PNG_BASE64 = "iVBORw0KGgo=";

test("keeps a single text block as a string", () => {
  assert.equal(toDecisionsState([{ type: "text", text: "Olá" }]), "Olá");
});

test("converts text, image and PDF into OpenRouter parts", () => {
  const state = toDecisionsState([
    { type: "text", text: "Resuma" },
    { type: "image", inline_data: { mime_type: "image/png", data: PNG_BASE64 } },
    { type: "document", inline_data: { mime_type: "application/pdf", data: "JVBERi0=" } },
  ]);
  assert.deepEqual(state, [
    "Resuma",
    { type: "image_url", image_url: { url: `data:image/png;base64,${PNG_BASE64}` } },
    { type: "file", file: { filename: "anexo.pdf", file_data: "data:application/pdf;base64,JVBERi0=" } },
  ]);
});

test("discards attachments without data and keeps only the text", () => {
  assert.equal(toDecisionsState([{ type: "text", text: "Oi" }, { type: "image", inline_data: {} }]), "Oi");
});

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
