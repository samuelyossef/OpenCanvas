import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STYLE_PRESETS,
  aspectScaleFor,
  clampScale,
  pushHistoryEntry,
  resolvePromptFilter,
  toImageCoords,
} from "./imageEditor.js";

test("every style preset builds a CSS filter for intensity 0 and 1", () => {
  for (const preset of STYLE_PRESETS) {
    assert.equal(typeof preset.filter(0), "string");
    assert.match(preset.filter(1), /\(/);
  }
});

test("prompt keywords map to a filter, with a neutral default", () => {
  assert.match(resolvePromptFilter("luz da manhã"), /brightness\(1\.16\)/);
  assert.match(resolvePromptFilter("cena de noite"), /brightness\(0\.76\)/);
  assert.equal(resolvePromptFilter(""), "contrast(1.1) saturate(1.18) brightness(1.02)");
});

test("aspectScaleFor extends the short side to reach a wider or taller ratio", () => {
  assert.deepEqual(aspectScaleFor(960, 640, 1), { w: 1, h: 1.5 });
  assert.deepEqual(aspectScaleFor(960, 640, 16 / 9), { w: 1.19, h: 1 });
  assert.deepEqual(aspectScaleFor(960, 640, null), { w: 1, h: 1 });
});

test("clampScale keeps values inside the allowed range", () => {
  assert.equal(clampScale(0.2), 1);
  assert.equal(clampScale(3), 1.9);
  assert.equal(clampScale(1.234), 1.23);
});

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
