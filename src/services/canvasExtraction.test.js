import { test } from "node:test";
import assert from "node:assert/strict";
import { hasPdfFiles, indexTextAttachments, loadAttachedPdfFiles, rememberAttachedFiles } from "./canvasExtraction.js";

const file = (name) => ({ name, size: 10, lastModified: 1 });

test("the PDFs of an attachment set are remembered for this session, keyed by the set", async () => {
  const pdf = file("contrato.pdf");
  const doc = file("notas.docx");
  const key = rememberAttachedFiles([pdf, doc]);
  assert.deepEqual(await loadAttachedPdfFiles(key), [pdf]);
  assert.deepEqual(await loadAttachedPdfFiles("nao-existe"), []);
  assert.deepEqual(await loadAttachedPdfFiles(undefined), []);
});

test("a set with no PDF remembers nothing", async () => {
  const key = rememberAttachedFiles([file("notas.docx")]);
  assert.deepEqual(await loadAttachedPdfFiles(key), []);
});

test("hasPdfFiles is true only when a PDF is in the set", () => {
  assert.equal(hasPdfFiles([{ name: "a.pdf" }]), true);
  assert.equal(hasPdfFiles([{ name: "a.docx" }, { name: "b.pptx" }]), false);
  assert.equal(hasPdfFiles([]), false);
});

const textFile = (name, content) => ({
  name,
  size: content.length,
  lastModified: 1,
  text: async () => content,
});

test("a TXT or Markdown attachment gets an index key; a file with no text gets none", async () => {
  const note = textFile("notas.txt", "Prazo de entrega: 30 dias.\nMulta por atraso: 2%.");
  const key = await indexTextAttachments([note]);
  assert.equal(typeof key, "string");
  assert.match(key, /notas\.txt/);
  assert.equal(await indexTextAttachments([textFile("vazio.md", "   \n  ")]), null);
});
