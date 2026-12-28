import { test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  MAX_EDIT_COLS,
  MAX_EDIT_ROWS,
  applyWorkbookEdit,
  parseWorkbookReply,
  workbookToEditableJson,
} from "./workbookEdit.js";

function makeWorkbook(sheets) {
  const wb = XLSX.utils.book_new();
  for (const [name, aoa] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
  }
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

function read(bytes, name) {
  const wb = XLSX.read(bytes, { type: "array", cellFormula: true });
  return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" });
}

test("workbookToEditableJson lists every sheet from A1 with values and formulas", () => {
  const bytes = makeWorkbook({
    Vendas: [
      ["Produto", "Qtd"],
      ["Café", 3],
    ],
    Resumo: [["Mês", "Valor"]],
  });
  const { sheets } = workbookToEditableJson(bytes);
  assert.deepEqual(
    sheets.map((s) => s.name),
    ["Vendas", "Resumo"]
  );
  assert.deepEqual(sheets[0].rows, [
    ["Produto", "Qtd"],
    ["Café", 3],
  ]);
  assert.equal(sheets[0].truncated, false);
});

test("formulas are sent as =... text", () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([[1], [2]]);
  sheet["A3"] = { t: "n", f: "SUM(A1:A2)", v: 3 };
  sheet["!ref"] = "A1:A3";
  XLSX.utils.book_append_sheet(wb, sheet, "Soma");
  const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
  assert.deepEqual(workbookToEditableJson(bytes).sheets[0].rows[2], ["=SUM(A1:A2)"]);
});

test("sheets over the size limit are marked truncated", () => {
  const big = Array.from({ length: MAX_EDIT_ROWS + 5 }, (_, i) => [i]);
  const bytes = makeWorkbook({ Grande: big, Pequena: [["a"]] });
  const { sheets } = workbookToEditableJson(bytes);
  assert.equal(sheets[0].truncated, true);
  assert.equal(sheets[1].truncated, false);
  assert.ok(sheets[0].rows.length <= MAX_EDIT_ROWS);
  const wide = [Array.from({ length: MAX_EDIT_COLS + 2 }, (_, i) => i)];
  assert.equal(workbookToEditableJson(makeWorkbook({ Larga: wide })).sheets[0].truncated, true);
});

test("parseWorkbookReply reads the chat text and the sheets to change", () => {
  const reply = parseWorkbookReply(
    'Claro:\n{"resposta":"Ordenei por Qtd.","planilha":{"abas":[{"nome":"Vendas","linhas":[["a"],["b"]]}]}}'
  );
  assert.equal(reply.chat, "Ordenei por Qtd.");
  assert.deepEqual(reply.edit, { sheets: [{ name: "Vendas", rows: [["a"], ["b"]] }] });
});

test("parseWorkbookReply with planilha null or invalid JSON changes nothing", () => {
  assert.equal(parseWorkbookReply('{"resposta":"Quantas linhas?","planilha":null}').edit, null);
  const plain = parseWorkbookReply("Não entendi o pedido.");
  assert.equal(plain.edit, null);
  assert.equal(plain.chat, "Não entendi o pedido.");
});

test("applyWorkbookEdit changes only the sheet named and keeps the others", () => {
  const bytes = makeWorkbook({
    Vendas: [
      ["Produto", "Qtd"],
      ["Café", 3],
    ],
    Resumo: [["Mês", "Valor"]],
  });
  const { bytes: next, applied } = applyWorkbookEdit(bytes, {
    sheets: [{ name: "Vendas", rows: [["Produto", "Qtd", "Total"], ["Café", 3, 9]] }],
  });
  assert.deepEqual(applied, ["Vendas"]);
  assert.deepEqual(read(next, "Vendas")[0], ["Produto", "Qtd", "Total"]);
  assert.deepEqual(read(next, "Vendas")[1], ["Café", 3, 9]);
  assert.deepEqual(read(next, "Resumo"), [["Mês", "Valor"]]);
});

test("applyWorkbookEdit keeps formulas written as =... and creates new sheets", () => {
  const bytes = makeWorkbook({ Vendas: [[1], [2]] });
  const { bytes: next } = applyWorkbookEdit(bytes, {
    sheets: [{ name: "Novo", rows: [["x", "y"], ["=1+1", 5]] }],
  });
  const wb = XLSX.read(next, { type: "array", cellFormula: true });
  assert.deepEqual(wb.SheetNames, ["Vendas", "Novo"]);
  assert.equal(wb.Sheets.Novo.A2.f, "1+1");
});

test("applyWorkbookEdit leaves sheets in skipNames untouched and reports them", () => {
  const bytes = makeWorkbook({ Grande: [["a"]], Pequena: [["b"]] });
  const { bytes: next, skipped } = applyWorkbookEdit(
    bytes,
    { sheets: [{ name: "Grande", rows: [["z"]] }, { name: "Pequena", rows: [["c"]] }] },
    new Set(["Grande"])
  );
  assert.deepEqual(skipped, ["Grande"]);
  assert.deepEqual(read(next, "Grande"), [["a"]]);
  assert.deepEqual(read(next, "Pequena"), [["c"]]);
});
