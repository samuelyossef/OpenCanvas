import { test } from "node:test";
import assert from "node:assert/strict";
import { versionsBeforeReplace } from "./canvasVersions.js";

test("a new document on top of the current one keeps the replaced text as a version", () => {
  const canvas = { title: "Contrato", content: "versão um", versions: [] };
  const versions = versionsBeforeReplace(canvas, "versão dois", { now: 1000 });
  assert.equal(versions.length, 1);
  assert.equal(versions[0].content, "versão um");
  assert.equal(versions[0].title, "Contrato");
});

test("no version when the replacement has the same text", () => {
  const canvas = { title: "Doc", content: "igual", versions: [] };
  assert.deepEqual(versionsBeforeReplace(canvas, "igual"), []);
});

test("no version when there was no document before", () => {
  assert.deepEqual(versionsBeforeReplace({ content: "   ", versions: [] }, "novo"), []);
  assert.deepEqual(versionsBeforeReplace({}, "novo"), []);
});
