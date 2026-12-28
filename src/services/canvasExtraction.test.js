import { test } from "node:test";
import assert from "node:assert/strict";
import { hasPdfFiles, loadAttachedPdfFiles, rememberAttachedFiles } from "./canvasExtraction.js";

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
