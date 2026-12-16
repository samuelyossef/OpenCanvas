import test from "node:test";
import assert from "node:assert/strict";

import { MAX_VERSIONS, addVersion, findVersion, restoreFromVersion, totalChars, versionsForStorage } from "./canvasVersions.js";

const v = (content, title = "") => ({ content, title });

test("adiciona um snapshot com id, data, título e conteúdo", () => {
  const list = addVersion([], v("primeiro", "Doc"), { now: 1000 });
  assert.equal(list.length, 1);
  assert.equal(list[0].content, "primeiro");
  assert.equal(list[0].title, "Doc");
  assert.equal(list[0].createdAt, 1000);
  assert.ok(list[0].id);
});

test("não duplica o snapshot quando nada mudou", () => {
  const once = addVersion([], v("igual"), { now: 1 });
  const twice = addVersion(once, v("igual"), { now: 2 });
  assert.equal(twice.length, 1);
  assert.equal(twice[0].createdAt, 1);
});

test("ignora conteúdo vazio", () => {
  assert.equal(addVersion([], v("   ", "  ")).length, 0);
});

test("poda os mais antigos quando passa do limite", () => {
  let list = [];
  for (let i = 0; i < MAX_VERSIONS + 3; i += 1) {
    list = addVersion(list, v(`versao ${i}`), { now: i + 1 });
  }
  assert.equal(list.length, MAX_VERSIONS);
  assert.equal(list[0].content, `versao 3`);
  assert.equal(list[list.length - 1].content, `versao ${MAX_VERSIONS + 2}`);
});

test("poda por orçamento de caracteres e sempre mantém o mais novo", () => {
  const big = "x".repeat(60);
  let list = addVersion([], v(big), { maxChars: 100 });
  list = addVersion(list, v(big), { maxChars: 100 });
  list = addVersion(list, v(big), { maxChars: 100 });
  assert.equal(list.length, 1);
  assert.equal(list[0].content, big);
  assert.ok(totalChars(list) <= 100);
});

test("um único conteúdo maior que o orçamento é mantido", () => {
  const huge = "y".repeat(500);
  const list = addVersion([], v(huge), { maxChars: 100 });
  assert.equal(list.length, 1);
  assert.equal(list[0].content, huge);
});

test("findVersion devolve a versão pelo id ou null", () => {
  const list = addVersion([], v("a"), { now: 7 });
  assert.equal(findVersion(list, list[0].id).content, "a");
  assert.equal(findVersion(list, "nao-existe"), null);
  assert.equal(findVersion(null, "x"), null);
});

test("versionsForStorage mantém só os campos conhecidos e poda os antigos", () => {
  const list = [
    { id: "1", createdAt: 1, title: "A", content: "a", extra: "x" },
    { id: "2", createdAt: 2, title: "B", content: "b" },
    { id: "3", createdAt: 3, title: "C", content: "c" },
  ];
  const kept = versionsForStorage(list, { max: 2 });
  assert.equal(kept.length, 2);
  assert.deepEqual(kept[0], { id: "2", createdAt: 2, title: "B", content: "b" });
  assert.deepEqual(kept[1], { id: "3", createdAt: 3, title: "C", content: "c" });
});

test("versionsForStorage devolve lista vazia para entrada inválida", () => {
  assert.deepEqual(versionsForStorage(null), []);
  assert.deepEqual(versionsForStorage("x"), []);
  assert.deepEqual(versionsForStorage([{ content: "" }]), []);
});

test("restoreFromVersion devolve título e conteúdo da versão", () => {
  assert.deepEqual(restoreFromVersion(v("texto", "Doc")), { content: "texto", title: "Doc" });
});

test("restoreFromVersion não mexe no título quando a versão não tem", () => {
  assert.deepEqual(restoreFromVersion(v("texto", "  ")), { content: "texto" });
});

test("restoreFromVersion devolve null para versão inválida", () => {
  assert.equal(restoreFromVersion(null), null);
  assert.equal(restoreFromVersion({ title: "x" }), null);
});
