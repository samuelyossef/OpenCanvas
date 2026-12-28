import { test } from "node:test";
import assert from "node:assert/strict";
import { itemsToLines } from "./pdfLayout.js";

const item = (str, x, y, width = str.length * 6) => ({ str, transform: [1, 0, 0, 1, x, y], width });

test("items on the same baseline form one line, read left to right", () => {
  const lines = itemsToLines([item("Olá", 60, 700, 18), item("mundo", 50, 700, 30)]);
  assert.equal(lines, "mundo Olá");
});

test("a wide gap between items starts a new column", () => {
  const lines = itemsToLines([
    item("Nome", 50, 700, 40),
    item("Valor", 300, 700, 30),
    item("Ana", 50, 680, 20),
    item("10", 300, 680, 10),
  ]);
  assert.equal(lines, "Nome | Valor\nAna | 10");
});

test("lines come out top to bottom, whatever the order of the items", () => {
  const lines = itemsToLines([item("segunda", 50, 600), item("primeira", 50, 700)]);
  assert.equal(lines, "primeira\nsegunda");
});

test("empty and blank items are ignored", () => {
  assert.equal(itemsToLines([item("   ", 50, 700), { str: "", transform: [1, 0, 0, 1, 0, 0] }]), "");
  assert.equal(itemsToLines([]), "");
});
