import { test } from "node:test";
import assert from "node:assert/strict";
import { DOC_KEY_PREFIX, buildDocumentIndex, documentFindings } from "./ragDocuments.js";

const pages = [
  { source: { fileName: "contrato.pdf", page: 2 }, origin: "ocr", lines: [{ text: "Multa por atraso de 10% ao mês", score: 0.9 }] },
  { source: { fileName: "contrato.pdf", page: 3 }, origin: "ocr", lines: [{ text: "Foro da comarca de São Paulo", score: 0.6 }] },
];

test("sem texto não há índice", async () => {
  assert.equal(await buildDocumentIndex([]), null);
});

test("a busca devolve achados com arquivo, página e confiança", async () => {
  const doc = await buildDocumentIndex(pages);
  const [first] = documentFindings(doc, "multa atraso");
  assert.ok(first.key.startsWith(DOC_KEY_PREFIX));
  assert.equal(first.label, '"contrato.pdf", página 2, linha 1 · confiança 90%');
  assert.match(first.text, /Multa por atraso/);
});

test("subpergunta sem relação com o documento não gera achado", async () => {
  assert.deepEqual(documentFindings(await buildDocumentIndex(pages), "receita de bolo"), []);
  assert.deepEqual(documentFindings(null, "multa"), []);
});

test("pinpointLine points to the line that matches the question, with its page line number", async () => {
  const pages = [
    {
      source: { fileName: "relatorio.pdf", page: 2 },
      origin: "text",
      lines: [{ text: "Região | Unidades | Receita" }, { text: "Sul | 540 | 6.750" }, { text: "Total | 1.200 | 15.000" }],
    },
  ];
  const { chunks } = await buildDocumentIndex(pages);
  const { pinpointLine } = await import("./ragDocuments.js");
  const { number, excerpt } = pinpointLine(chunks[0], "quantas unidades o Sul vendeu?");
  assert.equal(number, 2);
  assert.match(excerpt, /Sul \| 540/);
});
