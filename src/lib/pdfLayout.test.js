import { test } from "node:test";
import assert from "node:assert/strict";
import { itemsToLines } from "./pdfLayout.js";

const item = (str, x, y, width = str.length * 6) => ({ str, transform: [1, 0, 0, 1, x, y], width });

test("items on the same baseline form one cell, read left to right", () => {
  const lines = itemsToLines([item("Olá", 60, 700, 18), item("mundo", 50, 700, 30)]);
  assert.equal(lines, "mundo Olá");
});

test("aligned rows under a header become a Markdown table", () => {
  const lines = itemsToLines([
    item("Nome", 50, 700, 40),
    item("Valor", 300, 700, 30),
    item("Ana", 50, 680, 20),
    item("10", 300, 680, 10),
  ]);
  assert.equal(lines, "| Nome | Valor |\n| --- | --- |\n| Ana | 10 |");
});

test("a sales table keeps its four columns, even when a cell is close to its neighbour", () => {
  const lines = itemsToLines([
    item("Região", 192, 727, 32), item("Unidades", 244, 727, 42), item("Receita (R$)", 299, 727, 56), item("Margem", 367, 727, 37),
    item("Sul", 192, 709, 14), item("540", 244, 709, 17), item("6.750", 299, 709, 25), item("34%", 367, 709, 20),
    item("Nordeste", 192, 673, 41), item("280", 244, 673, 17), item("3.500", 299, 673, 25), item("29%", 367, 673, 20),
  ]);
  assert.equal(
    lines,
    "| Região | Unidades | Receita (R$) | Margem |\n| --- | --- | --- | --- |\n| Sul | 540 | 6.750 | 34% |\n| Nordeste | 280 | 3.500 | 29% |"
  );
});

test("a single row with two cells stays plain text, not a table", () => {
  const lines = itemsToLines([item("Total geral", 50, 700, 60), item("R$ 15.000", 300, 700, 50)]);
  assert.equal(lines, "Total geral | R$ 15.000");
});

test("lines come out top to bottom, whatever the order of the items", () => {
  const lines = itemsToLines([item("segunda", 50, 600), item("primeira", 50, 700)]);
  assert.equal(lines, "primeira\nsegunda");
});

test("empty and blank items are ignored", () => {
  assert.equal(itemsToLines([item("   ", 50, 700), { str: "", transform: [1, 0, 0, 1, 0, 0] }]), "");
  assert.equal(itemsToLines([]), "");
});
