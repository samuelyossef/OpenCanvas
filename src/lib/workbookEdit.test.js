import { test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { strFromU8, unzipSync } from "fflate";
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

function strOf(bytes) {
  return strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]);
}

function cellsOf(bytes, name) {
  const wb = XLSX.read(bytes, { type: "array", cellFormula: true });
  const sheet = wb.Sheets[name];
  const out = {};
  for (const key of Object.keys(sheet)) if (!key.startsWith("!")) out[key] = sheet[key];
  return out;
}

test("workbookToEditableJson lists non-empty cells by address", () => {
  const bytes = makeWorkbook({
    Vendas: [
      ["Produto", "Qtd"],
      ["Café", 3],
    ],
    Resumo: [["Mês"]],
  });
  const { sheets } = workbookToEditableJson(bytes);
  assert.deepEqual(
    sheets.map((s) => s.name),
    ["Vendas", "Resumo"]
  );
  assert.deepEqual(sheets[0].cells, { A1: "Produto", B1: "Qtd", A2: "Café", B2: 3 });
  assert.equal(sheets[0].truncated, false);
});

test("formulas are sent as =... text", () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([[1], [2]]);
  sheet["A3"] = { t: "n", f: "SUM(A1:A2)", v: 3 };
  sheet["!ref"] = "A1:A3";
  XLSX.utils.book_append_sheet(wb, sheet, "Soma");
  const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
  assert.equal(workbookToEditableJson(bytes).sheets[0].cells.A3, "=SUM(A1:A2)");
});

test("sheets over the size limit are marked truncated", () => {
  const big = Array.from({ length: MAX_EDIT_ROWS + 5 }, (_, i) => [i]);
  const { sheets } = workbookToEditableJson(makeWorkbook({ Grande: big, Pequena: [["a"]] }));
  assert.equal(sheets[0].truncated, true);
  assert.equal(sheets[1].truncated, false);
  const wide = [Array.from({ length: MAX_EDIT_COLS + 2 }, (_, i) => i)];
  assert.equal(workbookToEditableJson(makeWorkbook({ Larga: wide })).sheets[0].truncated, true);
});

test("parseWorkbookReply reads the chat text and the cells to write", () => {
  const reply = parseWorkbookReply(
    '{"resposta":"Adicionei o total.","planilha":{"abas":[{"nome":"Vendas","celulas":{"D1":"Total","D2":"=B2*C2"},"apagar":["E1"]}]}}'
  );
  assert.equal(reply.chat, "Adicionei o total.");
  assert.deepEqual(reply.edit, {
    sheets: [{ name: "Vendas", cells: { D1: "Total", D2: "=B2*C2" }, clear: ["E1"] }],
  });
});

test("parseWorkbookReply drops invalid addresses and values", () => {
  const reply = parseWorkbookReply(
    '{"resposta":"ok","planilha":{"abas":[{"nome":"V","celulas":{"A1":"x","zz":"y","B2":{"nested":1}}}]}}'
  );
  assert.deepEqual(reply.edit.sheets[0].cells, { A1: "x" });
});

test("parseWorkbookReply with planilha null or invalid JSON changes nothing", () => {
  assert.equal(parseWorkbookReply('{"resposta":"Quantas linhas?","planilha":null}').edit, null);
  const plain = parseWorkbookReply("Não entendi o pedido.");
  assert.equal(plain.edit, null);
  assert.equal(plain.chat, "Não entendi o pedido.");
});

test("applyWorkbookEdit writes the new column by address and keeps the other cells", () => {
  const bytes = makeWorkbook({
    Vendas: [
      ["Produto", "Qtd", "Preço"],
      ["Café", 3, 10],
      ["Açúcar", 2, 5],
    ],
    Resumo: [["Mês", "Valor"]],
  });
  const { bytes: next, applied } = applyWorkbookEdit(bytes, {
    sheets: [{ name: "Vendas", cells: { D1: "Total", D2: "=B2*C2", D3: "=B3*C3" }, clear: [] }],
  });
  assert.deepEqual(applied, ["Vendas"]);
  const cells = cellsOf(next, "Vendas");
  assert.equal(cells.A3.v, "Açúcar");
  assert.equal(cells.B3.v, 2);
  assert.equal(cells.C3.v, 5);
  // The formula keeps its text and stores its result, so viewers show 10 without recalculating.
  assert.match(strOf(next), /<c r="D3"><f>B3\*C3<\/f><v>10<\/v><\/c>/);
  assert.equal(cells.D1.v, "Total");
  assert.equal(cellsOf(next, "Resumo").A1.v, "Mês");
});

test("applyWorkbookEdit clears the cells listed in apagar", () => {
  const bytes = makeWorkbook({ Vendas: [["a", "b", "c"]] });
  const { bytes: next } = applyWorkbookEdit(bytes, {
    sheets: [{ name: "Vendas", cells: {}, clear: ["B1"] }],
  });
  const cells = cellsOf(next, "Vendas");
  assert.equal(cells.B1, undefined);
  assert.equal(cells.C1.v, "c");
});

test("applyWorkbookEdit reports sheets that do not exist and does not create them", () => {
  const bytes = makeWorkbook({ Vendas: [[1], [2]] });
  const { bytes: next, missing, applied } = applyWorkbookEdit(bytes, {
    sheets: [{ name: "Novo", cells: { A1: "x" }, clear: [] }],
  });
  assert.deepEqual(missing, ["Novo"]);
  assert.deepEqual(applied, []);
  const wb = XLSX.read(next, { type: "array" });
  assert.deepEqual(wb.SheetNames, ["Vendas"]);
});

test("applyWorkbookEdit leaves sheets in skipNames untouched and reports them", () => {
  const bytes = makeWorkbook({ Grande: [["a"]], Pequena: [["b"]] });
  const { bytes: next, skipped } = applyWorkbookEdit(
    bytes,
    {
      sheets: [
        { name: "Grande", cells: { A1: "z" }, clear: [] },
        { name: "Pequena", cells: { A1: "c" }, clear: [] },
      ],
    },
    new Set(["Grande"])
  );
  assert.deepEqual(skipped, ["Grande"]);
  assert.equal(cellsOf(next, "Grande").A1.v, "a");
  assert.equal(cellsOf(next, "Pequena").A1.v, "c");
});
