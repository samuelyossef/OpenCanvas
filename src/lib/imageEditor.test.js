import { test } from "node:test";
import assert from "node:assert/strict";
import { previousVersionIndex, pushHistoryEntry, toImageCoords } from "./imageEditor.js";

test("pushHistoryEntry discards redo steps after the current index", () => {
  const result = pushHistoryEntry(["a", "b", "c"], 0, "x");
  assert.deepEqual(result.history, ["a", "x"]);
  assert.equal(result.index, 1);
});

test("toImageCoords scales pointer position to image pixels", () => {
  const rect = { left: 10, top: 20, width: 480, height: 320 };
  assert.deepEqual(toImageCoords(250, 180, rect, 960, 640), { x: 480, y: 320 });
  assert.deepEqual(toImageCoords(0, 0, null, 960, 640), { x: 0, y: 0 });
});

test("previousVersionIndex compares with the version before the current one", () => {
  assert.equal(previousVersionIndex(2), 1);
  assert.equal(previousVersionIndex(0), 0);
});
