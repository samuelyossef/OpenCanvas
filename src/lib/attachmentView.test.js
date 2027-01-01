import { test } from "node:test";
import assert from "node:assert/strict";
import { attachmentDocumentKey, hasDocumentView } from "./attachmentView.js";

const chat = [
  { id: "u1", role: "user" },
  { id: "a1", role: "assistant", documentKey: "k1" },
  { id: "u2", role: "user" },
  { id: "a2", role: "assistant", documentKey: null },
  { id: "u3", role: "user" },
];

test("attachmentDocumentKey: the key comes from the answer to that message", () => {
  assert.equal(attachmentDocumentKey(chat, "u1"), "k1");
});

test("attachmentDocumentKey: never the key of another message's files", () => {
  assert.equal(attachmentDocumentKey(chat, "u2"), null);
  assert.equal(attachmentDocumentKey(chat, "u3"), null);
  assert.equal(attachmentDocumentKey(chat, "missing"), null);
});

test("hasDocumentView: documents open, images do not", () => {
  assert.equal(hasDocumentView({ name: "Guia.PDF" }), true);
  assert.equal(hasDocumentView({ name: "carta.docx" }), true);
  assert.equal(hasDocumentView({ name: "foto.png" }), false);
});
