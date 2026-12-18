import { test } from "node:test";
import assert from "node:assert/strict";
import { DOC_KEY_PREFIX, buildDocumentIndex, documentFindings } from "./ragDocuments.js";

const pages = [
  { source: { fileName: "contrato.pdf", page: 2 }, origin: "ocr", lines: [{ text: "Multa por atraso de 10% ao mês", score: 0.9 }] },
  { source: { fileName: "contrato.pdf", page: 3 }, origin: "ocr", lines: [{ text: "Foro da comarca de São Paulo", score: 0.6 }] },
];

test("sem texto não há índice", () => {
  assert.equal(buildDocumentIndex([]), null);
});

test("a busca devolve achados com arquivo, página e confiança", () => {
  const doc = buildDocumentIndex(pages);
  const [first] = documentFindings(doc, "multa atraso");
  assert.ok(first.key.startsWith(DOC_KEY_PREFIX));
  assert.equal(first.label, '"contrato.pdf", página 2, linha 1 · confiança 90%');
  assert.match(first.text, /Multa por atraso/);
});

test("subpergunta sem relação com o documento não gera achado", () => {
  assert.deepEqual(documentFindings(buildDocumentIndex(pages), "receita de bolo"), []);
  assert.deepEqual(documentFindings(null, "multa"), []);
});
