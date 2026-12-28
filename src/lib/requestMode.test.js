import { test } from "node:test";
import assert from "node:assert/strict";
import { buildThinkingConfig, isBasicRequest } from "./requestMode.js";

test("greetings and short factual questions are basic", () => {
  assert.equal(isBasicRequest({ prompt: "Oi, tudo bem?" }), true);
  assert.equal(isBasicRequest({ prompt: "Qual é a capital da França?" }), true);
  assert.equal(isBasicRequest({ prompt: "o que é um agente de IA?" }), true);
});

test("specific or task requests are not basic", () => {
  assert.equal(isBasicRequest({ prompt: "Crie um plano de marketing para o trimestre" }), false);
  assert.equal(isBasicRequest({ prompt: "Analise este contrato com cuidado" }), false);
  assert.equal(isBasicRequest({ prompt: "Escreva um script em Python que lê um CSV" }), false);
  assert.equal(isBasicRequest({ prompt: "Resuma https://example.com/artigo" }), false);
});

test("long messages are not basic", () => {
  const long = Array.from({ length: 30 }, () => "palavra").join(" ");
  assert.equal(isBasicRequest({ prompt: long }), false);
});

test("attachments, search, research, image and Canvas turns are never basic", () => {
  assert.equal(isBasicRequest({ prompt: "Oi", files: [{ name: "a.pdf" }] }), false);
  assert.equal(isBasicRequest({ prompt: "Oi", search: true }), false);
  assert.equal(isBasicRequest({ prompt: "Oi", research: true }), false);
  assert.equal(isBasicRequest({ prompt: "Oi", imageMode: true }), false);
  assert.equal(isBasicRequest({ prompt: "Oi", isIncrementalEdit: true }), false);
  assert.equal(isBasicRequest({ prompt: "Oi", hasSystemInstruction: true }), false);
});

test("empty text is not basic", () => {
  assert.equal(isBasicRequest({ prompt: "   " }), false);
  assert.equal(isBasicRequest({}), false);
});

test("thinking is minimal and not returned for basic turns", () => {
  assert.deepEqual(buildThinkingConfig({ basic: true, thinkingLevel: "HIGH" }), {
    thinkingLevel: "MINIMAL",
    includeThoughts: false,
  });
});

test("thinking keeps the chosen level for specific turns", () => {
  assert.deepEqual(buildThinkingConfig({ basic: false, thinkingLevel: "HIGH" }), {
    thinkingLevel: "HIGH",
    includeThoughts: true,
  });
});
