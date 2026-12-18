import { test } from "node:test";
import assert from "node:assert/strict";
import { saveCanvasVersion } from "./canvasVersions.js";

test("saving creates one version with the current title and content", () => {
  const result = saveCanvasVersion({ title: "Plano", content: "Texto v1" }, { now: 1000 });
  assert.equal(result.saved, true);
  assert.equal(result.canvasData.versions.length, 1);
  assert.equal(result.canvasData.versions[0].content, "Texto v1");
  assert.equal(result.canvasData.versions[0].title, "Plano");
});

test("saving the same document again does not create a duplicate version", () => {
  const first = saveCanvasVersion({ title: "Plano", content: "Texto v1" }, { now: 1000 });
  const again = saveCanvasVersion(first.canvasData, { now: 2000 });
  assert.equal(again.saved, false);
  assert.equal(again.canvasData.versions.length, 1);
});

test("a changed document saves a new version on top of the previous one", () => {
  const first = saveCanvasVersion({ title: "Plano", content: "Texto v1" }, { now: 1000 });
  const edited = { ...first.canvasData, content: "Texto v2" };
  const second = saveCanvasVersion(edited, { now: 2000 });
  assert.equal(second.saved, true);
  assert.deepEqual(second.canvasData.versions.map((v) => v.content), ["Texto v1", "Texto v2"]);
});

test("an empty document cannot be saved as a version", () => {
  const result = saveCanvasVersion({ title: "", content: "   " });
  assert.equal(result.saved, false);
});
