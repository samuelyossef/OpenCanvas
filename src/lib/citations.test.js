import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSourceList, citedSources, formatSourceLine, validateCitations } from "./citations.js";

test("a lista de fontes é numerada na ordem e sem duplicatas", () => {
  const { sources, numberOf } = buildSourceList([
    { key: "https://a.com/x", label: "A" },
    { key: "c2", label: "Contrato, p. 2", fileName: "contrato.pdf", page: 2, confidence: 0.92 },
    { key: "https://a.com/x", label: "A de novo" },
  ]);
  assert.deepEqual(sources.map((s) => s.n), [1, 2]);
  assert.equal(numberOf.get("c2"), 2);
  assert.equal(sources[0].label, "A");
});

test("citações com números válidos ficam e as inventadas saem", () => {
  const result = validateCitations("O prazo é 30 dias [1] e a multa é 10% [7] [2].", new Set([1, 2]));
  assert.equal(result.text, "O prazo é 30 dias [1] e a multa é 10% [2].");
  assert.deepEqual(result.used, [1, 2]);
  assert.deepEqual(result.invalid, [7]);
});

test("texto sem citações passa sem alteração", () => {
  const result = validateCitations("Sem fontes aqui.", new Set([1]));
  assert.equal(result.text, "Sem fontes aqui.");
  assert.deepEqual(result.used, []);
});

test("só as fontes citadas voltam, na ordem de número", () => {
  const { sources } = buildSourceList([{ key: "a", label: "A" }, { key: "b", label: "B" }, { key: "c", label: "C" }]);
  assert.deepEqual(citedSources(sources, [3, 1]).map((s) => s.label), ["A", "C"]);
});

test("linha de fonte de arquivo traz página e confiança do OCR", () => {
  assert.equal(
    formatSourceLine({ fileName: "contrato.pdf", page: 2, confidence: 0.91, label: "x" }),
    '"contrato.pdf", página 2 · confiança 91%'
  );
  assert.equal(formatSourceLine({ label: "Título da página", url: "https://a.com" }), "Título da página");
});
