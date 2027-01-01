import { test } from "node:test";
import assert from "node:assert/strict";
import { pickOriginalFile } from "./originalDocument.js";

const file = (name) => ({ name });

test("pickOriginalFile: no name gives the first file", () => {
  const files = [file("a.pdf"), file("b.pdf")];
  assert.equal(pickOriginalFile(files, null), files[0]);
});

test("pickOriginalFile: an exact name wins", () => {
  const files = [file("a.pdf"), file("b.pdf")];
  assert.equal(pickOriginalFile(files, "b.pdf"), files[1]);
});

test("pickOriginalFile: a name written a little differently still finds the file", () => {
  const files = [file("Relatório Vendas.pdf"), file("outro.pdf")];
  assert.equal(pickOriginalFile(files, "relatorio vendas.pdf"), files[0]);
  assert.equal(pickOriginalFile(files, "Relatorio-Vendas"), files[0]);
});

test("pickOriginalFile: with a single PDF, a different name is still that PDF", () => {
  const files = [file("fixture.pdf")];
  assert.equal(pickOriginalFile(files, "relatorio.pdf"), files[0]);
});

test("pickOriginalFile: with several PDFs and no match, nothing is picked", () => {
  const files = [file("a.pdf"), file("b.pdf")];
  assert.equal(pickOriginalFile(files, "c.pdf"), null);
  assert.equal(pickOriginalFile([], "a.pdf"), null);
});
