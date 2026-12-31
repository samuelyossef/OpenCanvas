import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSourceList, citedSources, formatSourceLine, mergeDocumentPages, validateCitations, validateDocumentCitations } from "./citations.js";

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

test("a citação de documento precisa existir: arquivo e página enviados", () => {
  const known = [
    { fileName: "contrato.pdf", page: 1 },
    { fileName: "contrato.pdf", page: 2 },
    { fileName: "foto.png", page: null },
  ];
  const text = 'A multa é de 2%. [Fonte: "contrato.pdf", página 2] Outro ponto [Fonte: "contrato.pdf", página 9] e [Fonte: "outro.pdf"] e [Fonte: "foto.png" · OCR local].';
  const { text: cleaned, invalid } = validateDocumentCitations(text, known);
  assert.match(cleaned, /\[Fonte: "contrato\.pdf", página 2\]/);
  assert.match(cleaned, /\[Fonte: "foto\.png" · OCR local\]/);
  assert.doesNotMatch(cleaned, /página 9/);
  assert.doesNotMatch(cleaned, /outro\.pdf/);
  assert.deepEqual(invalid, ['contrato.pdf, página 9', "outro.pdf"]);
});

test("a citação com linhas aparece no rótulo da fonte", () => {
  assert.equal(
    formatSourceLine({ fileName: "a.pdf", page: 3, lineStart: 4, lineEnd: 9, confidence: 0.91 }),
    '"a.pdf", página 3, linhas 4–9 · confiança 91%'
  );
  assert.equal(
    formatSourceLine({ fileName: "a.pdf", page: 3, lineStart: 4, lineEnd: 4 }),
    '"a.pdf", página 3, linha 4'
  );
});

test("citação com arquivo sem aspas e página inexistente é removida", () => {
  const known = [{ fileName: "contrato.pdf", page: 1 }];
  const { text, invalid } = validateDocumentCitations("Multa de 10% [Fonte: contrato.pdf, página 9].", known);
  assert.equal(text, "Multa de 10%.");
  assert.deepEqual(invalid, ["contrato.pdf, página 9"]);
});

test("citação com arquivo sem aspas e página válida fica", () => {
  const known = [{ fileName: "contrato.pdf", page: 1 }];
  const text = "Prazo de 30 dias [Fonte: contrato.pdf, página 1].";
  assert.equal(validateDocumentCitations(text, known).text, text);
});

test("abreviação p. e pág. da página é reconhecida", () => {
  const known = [{ fileName: "contrato.pdf", page: 2 }];
  const { text, invalid } = validateDocumentCitations('Foro [Fonte: "contrato.pdf", p. 3] e [Fonte: "contrato.pdf", pág. 2].', known);
  assert.equal(text, 'Foro e [Fonte: "contrato.pdf", pág. 2].');
  assert.deepEqual(invalid, ["contrato.pdf, página 3"]);
});

test("mergeDocumentPages junta listas sem repetir arquivo e página", () => {
  const merged = mergeDocumentPages(
    [{ fileName: "a.pdf", page: 1 }],
    [{ fileName: "a.pdf", page: 1 }, { fileName: "a.pdf", page: 2 }, { fileName: "", page: 1 }],
    undefined,
  );
  assert.deepEqual(merged, [
    { fileName: "a.pdf", page: 1 },
    { fileName: "a.pdf", page: 2 },
  ]);
});

test("uma fonte que não é arquivo e a formatação do texto ficam como estão", () => {
  const known = [{ fileName: "a.pdf", page: 1 }];
  const text = "- Item\n    - Subitem [Fonte: IBGE]\n    - Outro [Fonte: \"b.pdf\", página 1].";
  assert.equal(validateDocumentCitations(text, known).text, "- Item\n    - Subitem [Fonte: IBGE]\n    - Outro.");
});
