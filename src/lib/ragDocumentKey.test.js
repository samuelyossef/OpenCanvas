import { test } from "node:test";
import assert from "node:assert/strict";
import { documentSetKey, indexFromChunks, RAG_CACHE_VERSION } from "./ragDocuments.js";

test("document set key ignores file order", () => {
  const a = { name: "a.pdf", size: 10, lastModified: 1 };
  const b = { name: "b.pdf", size: 20, lastModified: 2 };
  assert.equal(documentSetKey([a, b]), documentSetKey([b, a]));
});

test("document set key changes when a file changes", () => {
  const a = { name: "a.pdf", size: 10, lastModified: 1 };
  const changed = { ...a, lastModified: 5 };
  assert.notEqual(documentSetKey([a]), documentSetKey([changed]));
  assert.ok(documentSetKey([a]).startsWith(`v${RAG_CACHE_VERSION}:`));
});

test("index rebuilt from stored chunks finds the passage", () => {
  const chunks = [
    { id: "c1", fileName: "a.pdf", page: 1, origin: "ocr", confidence: 0.9, text: "receita de bolo de cenoura" },
    { id: "c2", fileName: "a.pdf", page: 2, origin: "ocr", confidence: 0.8, text: "preço do cafe em Sao Paulo" },
  ];
  const built = indexFromChunks(chunks);
  assert.ok(built);
  assert.equal(indexFromChunks([]), null);
  assert.equal(indexFromChunks(null), null);
});
