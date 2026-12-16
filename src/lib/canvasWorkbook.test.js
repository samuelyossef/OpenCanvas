import { test } from "node:test";
import assert from "node:assert/strict";

import {
  isWorkbookFile,
  workbookExportName,
  workbookTitleFromName,
} from "./canvasWorkbook.js";

test("isWorkbookFile aceita planilhas e recusa o resto", () => {
  assert.equal(isWorkbookFile({ name: "vendas.xlsx" }), true);
  assert.equal(isWorkbookFile({ name: "VENDAS.XLSX" }), true);
  assert.equal(isWorkbookFile({ name: "dados.ods" }), true);
  assert.equal(isWorkbookFile({ name: "tabela.csv" }), true);
  assert.equal(isWorkbookFile({ name: "tabela.tsv" }), true);
  assert.equal(isWorkbookFile({ name: "texto.txt" }), false);
  assert.equal(isWorkbookFile({ name: "documento.docx" }), false);
  assert.equal(isWorkbookFile(undefined), false);
});

test("workbookTitleFromName tira só a última extensão", () => {
  assert.equal(workbookTitleFromName("relatorio.v2.xlsx"), "relatorio.v2");
  assert.equal(workbookTitleFromName("semextensao"), "semextensao");
  assert.equal(workbookTitleFromName(""), "Planilha");
});

test("workbookExportName sai sempre em .xlsx e sem caracteres proibidos", () => {
  assert.equal(workbookExportName("vendas"), "vendas.xlsx");
  assert.equal(workbookExportName("a/b:c"), "a-b-c.xlsx");
  assert.equal(workbookExportName(""), "planilha.xlsx");
});
