// Regression: the Canvas spreadsheet viewer no longer has a "Dark mode" control.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (...parts) => readFileSync(join(here, ...parts), "utf8");

test("the viewer menu does not offer Dark mode", () => {
  const viewer = read("extend", "xlsx-viewer.tsx");
  assert.doesNotMatch(viewer, /Dark mode/);
  assert.doesNotMatch(viewer, /showNightRenderToggle|shouldRenderNightMode|setNightRenderEnabled/);
});

test("Canvas spreadsheet screens do not store dark theme state", () => {
  for (const file of ["CanvasSpreadsheetView.jsx", "CanvasWorkbookView.jsx"]) {
    const source = read(file);
    assert.doesNotMatch(source, /isDark|IsDark/, file);
  }
});

test("View, Edit and Export remain on the spreadsheet screens", () => {
  const workbook = read("CanvasWorkbookView.jsx");
  assert.match(workbook, /workbook\.exportXlsx|Exportar \.xlsx/);
  assert.match(workbook, /readOnly=\{readOnly\}/);
  const viewer = read("extend", "xlsx-viewer.tsx");
  assert.match(viewer, /showUploadButton/);
});
