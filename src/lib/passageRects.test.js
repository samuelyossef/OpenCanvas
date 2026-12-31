import test from "node:test";
import assert from "node:assert/strict";
import { locatePassage } from "./passageRects.js";

const run = (text, x, y, width = text.length * 5) => ({ text, rect: { x, y, width, height: 10 } });

const table = [
  run("Região", 50, 100), run("Receita", 150, 100), run("Margem", 250, 100),
  run("Sul", 50, 120), run("6.750", 150, 120), run("34%", 250, 120),
  run("Sudeste", 50, 140), run("4.750", 150, 140), run("31%", 250, 140),
];

test("a table row is one box, from its first to its last cell", () => {
  assert.deepEqual(locatePassage(table, { quote: "Sudeste · 4.750 · 31%" }), [{ x: 50, y: 140, width: 210, height: 10 }]);
});

test("a row is found when the file lists the table column by column", () => {
  const byColumn = [0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => table[i]);
  assert.deepEqual(locatePassage(byColumn, { quote: "Sudeste · 4.750 · 31%" }), [{ x: 50, y: 140, width: 210, height: 10 }]);
});

test("only the quoted part of a line is marked, and a wrapped passage has a box per line", () => {
  const page = [run("Resumo. A região Sul", 0, 0, 200), run("teve a maior margem do ano.", 0, 20, 270)];
  assert.deepEqual(locatePassage(page, { quote: "A regiao sul teve a maior margem" }), [
    { x: 80, y: 0, width: 120, height: 10 },
    { x: 0, y: 20, width: 190, height: 10 },
  ]);
});

test("without a quote, the line that backs the claim is marked", () => {
  assert.equal(locatePassage(table, { claim: "A receita do Sudeste foi de R$ 4.750" })[0].y, 140);
  assert.equal(locatePassage(table, { quote: "texto que não existe aqui", claim: "O Sul teve 6.750" })[0].y, 120);
});

test("a passage that is not on the page marks nothing", () => {
  assert.deepEqual(locatePassage(table, { quote: "Norte · 9.999 · 12%", claim: "O Norte vendeu 9.999" }), []);
  assert.deepEqual(locatePassage([], { quote: "Sudeste" }), []);
  assert.deepEqual(locatePassage(table, {}), []);
});

test("the box follows the characters when the page gives them, also with loose marks at the end of the text", () => {
  const text = "média de 10,7 \u0018";
  const chars = [...text].map((c, i) => ({ x: i * 10, y: 0, width: c === "\u0018" ? 0 : 10, height: 10 }));
  const page = [{ text, chars, rect: { x: 0, y: 0, width: 130, height: 10 } }];
  assert.deepEqual(locatePassage(page, { quote: "média de 10,7" }), [{ x: 0, y: 0, width: 130, height: 10 }]);
});

test("a passage that runs across two columns is found by its pieces", () => {
  // The file lists the text as it was drawn: left and right column alternate, so neither order holds the quote.
  const twoColumns = [
    run("Skills make your MCP", 0, 0, 150),
    run("Reference C checklist", 300, 0, 150),
    run("integration more complete.", 0, 20, 150),
    run("Before upload", 300, 20, 150),
  ];
  const found = locatePassage(twoColumns, { quote: "Skills make your MCP integration more complete. Reference C checklist" });
  assert.ok(found.length >= 2, "a box per part of the passage");
  assert.ok(found.every((box) => box.width > 0 && box.height > 0));
});
