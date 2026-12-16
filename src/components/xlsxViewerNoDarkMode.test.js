// Regressão: o visualizador de planilha do Canvas não tem mais o controle "Dark mode".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (...parts) => readFileSync(join(here, ...parts), "utf8");

test("o menu do visualizador não oferece Dark mode", () => {
  const viewer = read("extend", "xlsx-viewer.tsx");
  assert.doesNotMatch(viewer, /Dark mode/);
  assert.doesNotMatch(viewer, /showNightRenderToggle|shouldRenderNightMode|setNightRenderEnabled/);
});

test("as telas de planilha do Canvas não guardam estado de tema escuro", () => {
  for (const file of ["CanvasSpreadsheetView.jsx", "CanvasWorkbookView.jsx"]) {
    const source = read(file);
    assert.doesNotMatch(source, /isDark|IsDark/, file);
  }
});

test("Visualizar, Editar e Exportar continuam nas telas de planilha", () => {
  const workbook = read("CanvasWorkbookView.jsx");
  assert.match(workbook, /Exportar \.xlsx/);
  assert.match(workbook, /readOnly=\{readOnly\}/);
  const viewer = read("extend", "xlsx-viewer.tsx");
  assert.match(viewer, /showUploadButton/);
});
