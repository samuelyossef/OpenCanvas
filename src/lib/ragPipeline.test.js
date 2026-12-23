// End-to-end check of the document RAG without the model: OCR pages -> chunks -> BM25 -> numbered sources
// -> [n] citations kept only when they point to a real source, and [Fonte: ...] checked against the pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDocumentIndex, documentFindings } from "./ragDocuments.js";
import { buildSourceList, formatSourceLine, validateCitations, validateDocumentCitations } from "./citations.js";

const pages = [
  {
    source: { fileName: "contrato.pdf", page: 1 },
    origin: "ocr",
    lines: [
      { text: "Cláusula 1. O prazo de entrega é de 30 dias corridos.", score: 0.97 },
      { text: "Cláusula 2. A multa por atraso é de 10% ao mês.", score: 0.95 },
    ],
  },
  {
    source: { fileName: "contrato.pdf", page: 2 },
    origin: "ocr",
    lines: [{ text: "Cláusula 3. O foro competente é o de São Paulo.", score: 0.91 }],
  },
];

test("pipeline: pergunta sobre o prazo cita a página certa com [n] válido", async () => {
  const built = await buildDocumentIndex(pages);
  const findings = documentFindings(built, "qual o prazo de entrega?", 2);
  const { sources } = buildSourceList(findings);
  assert.equal(sources.length, 1);
  assert.equal(formatSourceLine(sources[0]), '"contrato.pdf", página 1, linhas 1–2 · confiança 96%');

  const answer = "O prazo é de 30 dias corridos [1]. A cidade do foro é Rio [7].";
  const checked = validateCitations(answer, new Set(sources.map((s) => s.n)));
  assert.equal(checked.text, "O prazo é de 30 dias corridos [1]. A cidade do foro é Rio.");
  assert.deepEqual(checked.used, [1]);
  assert.deepEqual(checked.invalid, [7]);
});

test("pipeline: [Fonte: ...] com página inexistente sai, com página real fica", async () => {
  const known = pages.map((p) => p.source);
  const answer = 'Prazo de 30 dias [Fonte: "contrato.pdf", página 1]. Foro em SP [Fonte: contrato.pdf, página 2]. Multa [Fonte: contrato.pdf, página 5].';
  const { text, invalid } = validateDocumentCitations(answer, known);
  assert.equal(text, 'Prazo de 30 dias [Fonte: "contrato.pdf", página 1]. Foro em SP [Fonte: contrato.pdf, página 2]. Multa.');
  assert.deepEqual(invalid, ["contrato.pdf, página 5"]);
});

test("pipeline: sem páginas OCR não há índice nem fontes", async () => {
  assert.equal(await buildDocumentIndex([]), null);
  assert.deepEqual(documentFindings(null, "prazo"), []);
});
