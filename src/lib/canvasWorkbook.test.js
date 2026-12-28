import * as XLSX from "xlsx";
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

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { contentFromWorkbookBytes, summarizeWorkbook, toXlsxBytes } from "./canvasWorkbook.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => new Uint8Array(readFileSync(join(here, "__fixtures__", name)));

test("summarizeWorkbook lista abas e contagens de um .xlsx real", () => {
  const { sheets, text } = summarizeWorkbook(fixture("sample.xlsx"));
  assert.ok(sheets.length >= 1);
  assert.ok(sheets.every((s) => s.name && s.rows >= 0 && s.cols >= 0));
  assert.match(text, /visualizar a planilha ou editar no Canvas/);
});

test("summarizeWorkbook diz quais são as colunas de cada aba", () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Produto", "Qtd"], ["Café", 3]]), "Vendas");
  const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
  const { text } = summarizeWorkbook(bytes);
  assert.match(text, /"Vendas": 2 linhas × 2 colunas \(colunas: Produto, Qtd\)/);
});

test("contentFromWorkbookBytes devolve o texto das abas e o CSV puro", () => {
  const text = contentFromWorkbookBytes(fixture("sample.xlsx"), "sample.xlsx");
  assert.match(text, /## Planilha:/);
  const csv = contentFromWorkbookBytes(new TextEncoder().encode("a,b\n1,2"), "x.csv");
  assert.equal(csv, "a,b\n1,2");
});

test("toXlsxBytes converte csv para um .xlsx real e mantém o xlsx intacto", () => {
  const xlsx = toXlsxBytes(new TextEncoder().encode("a,b\n1,2"), "x.csv");
  // zip file signature (xlsx)
  assert.equal(xlsx[0], 0x50);
  assert.equal(xlsx[1], 0x4b);
  const original = fixture("sample.xlsx");
  assert.equal(toXlsxBytes(original, "sample.xlsx"), original);
});
