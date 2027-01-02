import test from "node:test";
import assert from "node:assert/strict";
import { headingLevel, joinMarkdownBlocks, markdownTable } from "./officeMarkdown.js";

test("heading levels come from the Word style names, in English and Portuguese", () => {
  assert.equal(headingLevel("Heading1"), 1);
  assert.equal(headingLevel("heading 3"), 3);
  assert.equal(headingLevel("Ttulo2"), 2);
  assert.equal(headingLevel("Título 4"), 4);
  assert.equal(headingLevel("Title"), 1);
  assert.equal(headingLevel("Ttulo"), 1);
  assert.equal(headingLevel("Normal"), 0);
  assert.equal(headingLevel(undefined), 0);
});

test("a table has a header, a separator and its rows, padded to the widest row", () => {
  assert.equal(
    markdownTable([["A", "B", "C"], ["1", "2"], ["x\ny", "z|w"]]),
    "| A | B | C |\n| --- | --- | --- |\n| 1 | 2 |  |\n| x y | z\\|w |  |"
  );
  assert.equal(markdownTable([]), "");
  assert.equal(markdownTable([[]]), "");
});

test("a table gets a blank line before and after it, and empty blocks are dropped", () => {
  const table = "| A |\n| --- |\n| 1 |";
  assert.equal(joinMarkdownBlocks(["Antes", "", table, "Depois"]), `Antes\n\n${table}\n\nDepois`);
  assert.equal(joinMarkdownBlocks([table, table]), `${table}\n\n${table}`);
});
