import { test } from "node:test";
import assert from "node:assert/strict";
import { OCR_MIN_TEXT_CHARS, averageScore, buildOcrBlock, formatSourceLabel, ocrSourceList, pageNeedsOcr } from "./ocrText.js";

test("página com pouco texto na camada de texto precisa de OCR", () => {
  assert.equal(pageNeedsOcr(""), true);
  assert.equal(pageNeedsOcr("   \n  "), true);
  assert.equal(pageNeedsOcr("x".repeat(OCR_MIN_TEXT_CHARS - 1)), true);
  assert.equal(pageNeedsOcr("x".repeat(OCR_MIN_TEXT_CHARS)), false);
  assert.equal(pageNeedsOcr(null), true);
});

test("média de confiança ignora valores inválidos e devolve null sem linhas", () => {
  assert.equal(averageScore([]), null);
  assert.equal(averageScore([{ score: 0.8 }, { score: 0.6 }, { score: NaN }]), 0.7);
});

test("rótulo de fonte cita arquivo e página quando houver", () => {
  assert.equal(formatSourceLabel({ fileName: "foto.png" }), '"foto.png"');
  assert.equal(formatSourceLabel({ fileName: "contrato.pdf", page: 2 }), '"contrato.pdf", página 2');
});

test("bloco traz a fonte e a confiança de cada trecho e ignora fontes sem texto", () => {
  const block = buildOcrBlock([
    { source: { fileName: "a.pdf", page: 1 }, lines: [{ text: "Olá", score: 0.9 }, { text: " mundo ", score: 0.8 }] },
    { source: { fileName: "a.pdf", page: 2 }, lines: [{ text: "   ", score: 0.5 }] },
  ]);
  assert.match(block, /\[Fonte: "a\.pdf", página 1 · OCR local · confiança média 85%\]\nOlá\nmundo/);
  assert.match(block, /cite a fonte entre colchetes/);
  assert.doesNotMatch(block, /página 2/);
});

test("sem texto reconhecido o bloco fica vazio e o resumo de fontes também", () => {
  const results = [{ source: { fileName: "vazio.png" }, lines: [] }];
  assert.equal(buildOcrBlock(results), "");
  assert.deepEqual(ocrSourceList(results), []);
});

test("resumo de fontes lista só as que tiveram texto", () => {
  const results = [
    { source: { fileName: "a.pdf", page: 3 }, lines: [{ text: "texto", score: 0.9 }] },
    { source: { fileName: "a.pdf", page: 4 }, lines: [] },
  ];
  assert.deepEqual(ocrSourceList(results), [{ label: '"a.pdf", página 3', confidence: 0.9 }]);
});
