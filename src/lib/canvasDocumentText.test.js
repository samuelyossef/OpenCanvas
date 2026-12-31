import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_CANVAS_DOCUMENT_CHARS, buildPagedDocument, combineExtractedDocuments, limitDocumentText, documentTitleFromName, isCanvasDocumentFile, isIndexableTextFile, joinPdfPages } from "./canvasDocumentText.js";

test("only PDF, Word and PowerPoint files go straight to the Canvas", () => {
  assert.equal(isCanvasDocumentFile({ name: "contrato.PDF" }), true);
  assert.equal(isCanvasDocumentFile({ name: "relatorio.docx" }), true);
  assert.equal(isCanvasDocumentFile({ name: "old.doc" }), true);
  assert.equal(isCanvasDocumentFile({ name: "apresentacao.pptx" }), true);
  assert.equal(isCanvasDocumentFile({ name: "planilha.xlsx" }), false);
  assert.equal(isCanvasDocumentFile({ name: "foto.png" }), false);
  assert.equal(isCanvasDocumentFile(undefined), false);
});

test("the title is the file name without its extension", () => {
  assert.equal(documentTitleFromName("contrato final.pdf"), "contrato final");
  assert.equal(documentTitleFromName(""), "Documento");
});

test("pages become sections with their number, and empty pages say so", () => {
  const doc = buildPagedDocument([
    { number: 1, text: "Primeira página" },
    { number: 2, text: "   " },
  ]);
  assert.equal(doc, "## Página 1\n\nPrimeira página\n\n## Página 2\n\n(sem texto nesta página)");
});

test("several files are joined with a heading per file", () => {
  const combined = combineExtractedDocuments([
    { title: "a", content: "A", ocrSources: [{ label: "x" }], ocrPages: [{ fileName: "a.pdf", page: 1 }] },
    { title: "b", content: "B" },
  ]);
  assert.equal(combined.title, "a + b");
  assert.equal(combined.content, "# a\n\nA\n\n# b\n\nB");
  assert.equal(combined.ocrSources.length, 1);
  assert.equal(combined.ocrPages.length, 1);
  assert.equal(combined.names, "a, b");
});

test("one file keeps its own title and content", () => {
  const combined = combineExtractedDocuments([{ title: "a", content: "A" }]);
  assert.equal(combined.title, "a");
  assert.equal(combined.content, "A");
});

test("a document longer than the Canvas limit is cut and says so", () => {
  const long = "a".repeat(MAX_CANVAS_DOCUMENT_CHARS + 10);
  const cut = limitDocumentText(long);
  assert.ok(cut.startsWith("a".repeat(MAX_CANVAS_DOCUMENT_CHARS)));
  assert.match(cut, /Texto cortado/);
  assert.equal(limitDocumentText("curto"), "curto");
  const pagesDoc = buildPagedDocument([{ number: 1, text: long }]);
  assert.match(pagesDoc, /Texto cortado/);
});

test("the PDF text for the model keeps the number of each page, also after a page with no text", () => {
  assert.equal(joinPdfPages(["Um   dois", " ", "Três"]).text, "[Página 1]\nUm dois\n\n[Página 3]\nTrês");
  assert.deepEqual(joinPdfPages(["", " "]), { text: "", unsentPages: [] });
});

test("a long PDF says which pages did not fit in the text", () => {
  const { text, unsentPages } = joinPdfPages(["a".repeat(50), "b".repeat(50), "", "c", "d"], 100);
  assert.match(text, /\[Página 2\]\nb+\n\[texto truncado\]$/);
  assert.deepEqual(unsentPages, [4, 5]);
  assert.deepEqual(joinPdfPages(["abc", "def"], 100).unsentPages, []);
});

test("TXT and Markdown are indexed for follow-up questions, but do not open in the Canvas", () => {
  assert.equal(isIndexableTextFile({ name: "notas.txt" }), true);
  assert.equal(isIndexableTextFile({ name: "README.MD" }), true);
  assert.equal(isIndexableTextFile({ name: "leia.markdown" }), true);
  assert.equal(isIndexableTextFile({ name: "dados.csv" }), false);
  assert.equal(isIndexableTextFile({ name: "contrato.pdf" }), false);
  assert.equal(isIndexableTextFile(undefined), false);
  assert.equal(isCanvasDocumentFile({ name: "notas.txt" }), false);
  assert.equal(isCanvasDocumentFile({ name: "README.md" }), false);
});
