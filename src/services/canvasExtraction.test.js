import { test } from "node:test";
import assert from "node:assert/strict";
import { getAttachedPdfFiles, rememberAttachedFiles } from "./canvasExtraction.js";

const file = (name) => ({ name, size: 10, lastModified: 1 });

test("the PDFs of an attachment set are remembered for this session, keyed by the set", () => {
  const pdf = file("contrato.pdf");
  const doc = file("notas.docx");
  const key = rememberAttachedFiles([pdf, doc]);
  assert.deepEqual(getAttachedPdfFiles(key), [pdf]);
  assert.deepEqual(getAttachedPdfFiles("nao-existe"), []);
  assert.deepEqual(getAttachedPdfFiles(undefined), []);
});

test("a set with no PDF remembers nothing", () => {
  const key = rememberAttachedFiles([file("notas.docx")]);
  assert.deepEqual(getAttachedPdfFiles(key), []);
});
