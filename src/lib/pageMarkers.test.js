import { test } from "node:test";
import assert from "node:assert/strict";
import { expandPageMarkers } from "./pageMarkers.js";
import { findCitations } from "./citationView.js";

test("expandPageMarkers: a single page becomes a file and page marker", () => {
  assert.equal(expandPageMarkers("Gera a skill [p. 16].", "guia.pdf"), 'Gera a skill ["guia.pdf", página 16].');
});

test("expandPageMarkers: several pages become one marker each", () => {
  assert.equal(
    expandPageMarkers("Frases [p. 16; p. 29]:", "guia.pdf"),
    'Frases ["guia.pdf", página 16] ["guia.pdf", página 29]:'
  );
  assert.equal(expandPageMarkers("x [p. 16; p. 17].", "guia.pdf"), 'x ["guia.pdf", página 16] ["guia.pdf", página 17].');
});

test("expandPageMarkers: accepts página and page forms", () => {
  assert.equal(expandPageMarkers("[página 3, p. 4]", "a.pdf"), '["a.pdf", página 3] ["a.pdf", página 4]');
  assert.equal(expandPageMarkers("[page 5]", "a.pdf"), '["a.pdf", página 5]');
});

test("expandPageMarkers: without a single file the text stays as it is", () => {
  assert.equal(expandPageMarkers("veja [p. 16]", null), "veja [p. 16]");
});

test("expandPageMarkers: numbered references and links are not touched", () => {
  assert.equal(expandPageMarkers("fonte [1] e [p. 2](https://x.com)", "a.pdf"), "fonte [1] e [p. 2](https://x.com)");
});

test("expandPageMarkers: the result is a citation the viewer can read", () => {
  const out = expandPageMarkers("Frases [p. 16; p. 29].", "guia.pdf");
  assert.deepEqual(findCitations(out).map((c) => [c.fileName, c.page]), [["guia.pdf", 16], ["guia.pdf", 29]]);
});

test("expandPageMarkers: page and line, as the model copies it from the passage labels", () => {
  assert.equal(
    expandPageMarkers("no prompt [p. 11, linha 8].", "a.pdf"),
    'no prompt ["a.pdf", página 11, linha 8].'
  );
  assert.equal(
    expandPageMarkers("[p. 11, linha 40; p. 12, linha 9]", "a.pdf"),
    '["a.pdf", página 11, linha 40] ["a.pdf", página 12, linha 9]'
  );
});

test("expandPageMarkers: other ways of writing the same place", () => {
  const one = '["a.pdf", página 11, linha 8]';
  for (const mark of ["(p. 11, linha 8)", "【p. 11, linha 8】", "[pág. 11, línea 8]", "[page 11, line 8]", "[p. 11, l. 8]", "[p. 11, linhas 8–10]", "[p. 11, linhas 8 e 9]", "[Fonte: p. 11, linha 8]", "[documento, página 11, linha 8]", "[página 11: linha 8]"]) {
    assert.equal(expandPageMarkers(mark, "a.pdf"), one, mark);
  }
  assert.equal(expandPageMarkers("[p. 13, tabela]", "a.pdf"), '["a.pdf", página 13]');
  assert.equal(
    expandPageMarkers("[pp. 11-13]", "a.pdf"),
    '["a.pdf", página 11] ["a.pdf", página 12] ["a.pdf", página 13]'
  );
  assert.equal(expandPageMarkers("[p. 11 e 24]", "a.pdf"), '["a.pdf", página 11] ["a.pdf", página 24]');
});

test("expandPageMarkers: text that is not a page stays", () => {
  for (const text of ["(P1) urgente", "(veja a página anterior)", "[linha 8]", "(em 2024, p. ex.)", '["a.pdf", página 2, linha 1]']) {
    assert.equal(expandPageMarkers(text, "b.pdf"), text);
  }
});

test("expandPageMarkers: with several documents the place says which one", () => {
  const fileFor = ({ page }) => (page === 3 ? "a.pdf" : null);
  assert.equal(expandPageMarkers("[p. 3]", fileFor), '["a.pdf", página 3]');
  assert.equal(expandPageMarkers("[p. 9] e [p. 3; p. 9]", fileFor), "[p. 9] e [p. 3; p. 9]");
});
