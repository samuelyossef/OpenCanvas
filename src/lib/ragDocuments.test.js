import { test } from "node:test";
import assert from "node:assert/strict";
import { DOC_KEY_PREFIX, buildDocumentIndex, documentFindings, pinpointLine } from "./ragDocuments.js";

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
  const found = pinpointLine(chunks[0], "quantas unidades o Sul vendeu?");
  assert.equal(found.kind, "line");
  assert.equal(found.number, 2);
  assert.match(found.excerpt, /Sul \| 540/);
});

test("when the best match is a table header, the whole table is the source", async () => {
  const pages = [
    {
      source: { fileName: "relatorio.pdf", page: 2 },
      origin: "text",
      lines: [{ text: "| Região | Margem |" }, { text: "| --- | --- |" }, { text: "| Sul | 34% |" }],
    },
  ];
  const { chunks } = await buildDocumentIndex(pages);
  const { pinpointLine } = await import("./ragDocuments.js");
  const found = pinpointLine(chunks[0], "qual a margem?");
  assert.equal(found.kind, "table");
  assert.match(found.excerpt, /Sul \| 34%/);
});

test("when no line matches, the whole chunk is the source", async () => {
  const { chunks } = await buildDocumentIndex([{ source: { fileName: "a.pdf", page: 1 }, origin: "text", lines: [{ text: "texto sem relação" }] }]);
  const { pinpointLine } = await import("./ragDocuments.js");
  assert.equal(pinpointLine(chunks[0], "receita de bolo").kind, "passage");
});

test("pinpointLine cites the whole table when a table row matches", () => {
  const chunk = {
    text: "| Região | Unidades | Receita |\n| Sul | 540 | 6.750 |\n| Sudeste | 620 | 4.750 |",
    lineStart: 1,
    lineNumbers: [2, 3, 4],
  };
  const found = pinpointLine(chunk, "receita do sudeste");
  assert.equal(found.kind, "table");
  assert.match(found.excerpt, /Região[\s\S]*Sudeste/);
});

test("pinpointLine matches words without accents", () => {
  const chunk = { text: "Nota interna\nDecisão tomada em março: 40 unidades", lineStart: 1, lineNumbers: [4, 5] };
  const found = pinpointLine(chunk, "qual foi a decisao?");
  assert.equal(found.kind, "line");
  assert.equal(found.number, 5);
});

test("pinpointLine does not cite a page heading for a question that names the page", () => {
  const chunk = {
    text: "## Página 2\n| Região | Unidades | Receita |\n| Sudeste | 620 | 4.750 |",
    lineStart: 1,
    lineNumbers: [1, 2, 3],
  };
  const found = pinpointLine(chunk, "de qual página vem a receita do Sudeste?");
  assert.equal(found.kind, "table");
  assert.match(found.excerpt, /Sudeste/);
});
