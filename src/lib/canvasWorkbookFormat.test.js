import { test } from "node:test";
import assert from "node:assert/strict";

import {
  alignmentStyle,
  borderStyle,
  clearFormatStyle,
  colorInput,
  columnWidthPx,
  fillStyle,
  fontStyle,
  rangesForSelection,
  selectedColumn,
} from "./canvasWorkbookFormat.js";

test("colorInput accepts #RRGGBB and RRGGBB and rejects anything else", () => {
  assert.deepEqual(colorInput("#2563eb"), { colorType: "rgb", hex: "2563EB" });
  assert.deepEqual(colorInput("ff0000"), { colorType: "rgb", hex: "FF0000" });
  assert.equal(colorInput("red"), null);
  assert.equal(colorInput("#fff"), null);
  assert.equal(colorInput(""), null);
  assert.equal(colorInput(undefined), null);
});

test("fontStyle changes only the keys it receives", () => {
  assert.deepEqual(fontStyle({ bold: true }), { font: { bold: true } });
  assert.deepEqual(fontStyle({ italic: false }), { font: { italic: false } });
  assert.deepEqual(fontStyle({ color: "#00ff00" }), {
    font: { color: { colorType: "rgb", hex: "00FF00" } },
  });
  assert.equal(fontStyle({ color: "nope" }), null);
});

test("fillStyle builds a solid background and rejects invalid colors", () => {
  assert.deepEqual(fillStyle("#FFF2CC"), {
    fill: { fillType: "solid", color: { colorType: "rgb", hex: "FFF2CC" } },
  });
  assert.equal(fillStyle("yellow"), null);
});

test("alignmentStyle accepts only the four horizontal values", () => {
  assert.deepEqual(alignmentStyle("center"), { alignment: { horizontal: "center" } });
  assert.equal(alignmentStyle("justify"), null);
});

test("borderStyle sets all four edges or clears them", () => {
  const all = borderStyle("all").border;
  assert.deepEqual(Object.keys(all).sort(), ["bottom", "left", "right", "top"]);
  assert.equal(all.top.style, "thin");
  assert.equal(all.top.color.hex, "BFBFBF");
  const none = borderStyle("none").border;
  assert.ok(Object.values(none).every((edge) => edge.style === "none"));
  assert.equal(borderStyle("diagonal"), null);
});

test("borderStyle returns separate edge objects, not a shared reference", () => {
  const { border } = borderStyle("all");
  border.top.style = "medium";
  assert.equal(border.bottom.style, "thin");
});

test("clearFormatStyle resets bold, italic, fill, borders and alignment", () => {
  const style = clearFormatStyle();
  assert.deepEqual(style.font, { bold: false, italic: false });
  assert.deepEqual(style.fill, { fillType: "none" });
  assert.equal(style.alignment.horizontal, "general");
  assert.ok(Object.values(style.border).every((edge) => edge.style === "none"));
});

test("columnWidthPx rounds and enforces the limits", () => {
  assert.equal(columnWidthPx("120.4"), 120);
  assert.equal(columnWidthPx(15), null);
  assert.equal(columnWidthPx(1001), null);
  assert.equal(columnWidthPx("abc"), null);
  assert.equal(columnWidthPx(16), 16);
});

test("rangesForSelection prefers the selection ranges, then the range, then the active cell", () => {
  const a = { start: { row: 0, col: 0 }, end: { row: 1, col: 1 } };
  const b = { start: { row: 3, col: 2 }, end: { row: 3, col: 2 } };
  assert.deepEqual(rangesForSelection({ selectionRanges: [a, b] }), [a, b]);
  assert.deepEqual(rangesForSelection({ selection: a, selectionRanges: [] }), [a]);
  assert.deepEqual(rangesForSelection({ activeCell: { row: 4, col: 5 } }), [
    { start: { row: 4, col: 5 }, end: { row: 4, col: 5 } },
  ]);
  assert.deepEqual(rangesForSelection({}), []);
  assert.deepEqual(rangesForSelection({ selection: { start: null } }), []);
});

test("selectedColumn uses the selection start, then the active cell", () => {
  assert.equal(selectedColumn({ selection: { start: { row: 0, col: 3 }, end: { row: 2, col: 4 } } }), 3);
  assert.equal(selectedColumn({ activeCell: { row: 1, col: 6 } }), 6);
  assert.equal(selectedColumn({}), null);
});
