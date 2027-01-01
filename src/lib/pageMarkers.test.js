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
