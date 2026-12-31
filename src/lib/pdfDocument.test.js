import { test } from "node:test";
import assert from "node:assert/strict";
import { destroyPdfDocument } from "./pdfDocument.js";

test("destroys the loading task, which owns the worker in pdf.js 6", async () => {
  let destroyed = 0;
  await destroyPdfDocument({ loadingTask: { destroy: async () => { destroyed += 1; } } });
  assert.equal(destroyed, 1);
});

test("falls back to the document's own destroy() in older versions", async () => {
  let destroyed = 0;
  await destroyPdfDocument({ destroy: () => { destroyed += 1; } });
  assert.equal(destroyed, 1);
});

test("does nothing without a document, and never throws", async () => {
  await destroyPdfDocument(null);
  await destroyPdfDocument({});
  await destroyPdfDocument({ loadingTask: { destroy: () => Promise.reject(new Error("x")) } });
});
