import test from "node:test";
import assert from "node:assert/strict";

import { diffLines, summarizeDiff } from "./textDiff.js";

test("textos iguais geram só linhas iguais", () => {
  const parts = diffLines("a\nb", "a\nb");
  assert.deepEqual(parts.map((p) => p.type), ["same", "same"]);
  assert.deepEqual(summarizeDiff(parts), { same: 2, added: 0, removed: 0 });
});

test("linha alterada aparece como remoção seguida de adição", () => {
  const parts = diffLines("a\nb\nc", "a\nB\nc");
  assert.deepEqual(parts.map((p) => [p.type, p.text]), [
    ["same", "a"],
    ["remove", "b"],
    ["add", "B"],
    ["same", "c"],
  ]);
});

test("linhas adicionadas e removidas são contadas", () => {
  const parts = diffLines("um\ndois", "um\nmeio\ndois\nfim");
  assert.equal(parts.filter((p) => p.type === "add").length, 2);
  assert.equal(parts.filter((p) => p.type === "remove").length, 0);
  assert.deepEqual(summarizeDiff(parts), { same: 2, added: 2, removed: 0 });
});

test("remove linha do meio", () => {
  const parts = diffLines("a\nb\nc", "a\nc");
  assert.deepEqual(parts.map((p) => p.type), ["same", "remove", "same"]);
});

test("texto vazio antes vira tudo adição", () => {
  const parts = diffLines("", "a\nb");
  assert.deepEqual(parts, [
    { type: "add", text: "a", beforeLine: null, afterLine: 1 },
    { type: "add", text: "b", beforeLine: null, afterLine: 2 },
  ]);
});

test("mantém a numeração das linhas nos dois lados", () => {
  const parts = diffLines("a\nb", "a\nb\nc");
  const last = parts[parts.length - 1];
  assert.deepEqual(last, { type: "add", text: "c", beforeLine: null, afterLine: 3 });
});

test("normaliza CRLF e ignora a diferença de fim de arquivo", () => {
  assert.deepEqual(diffLines("a\r\nb\r\n", "a\nb").map((p) => p.type), ["same", "same"]);
});
