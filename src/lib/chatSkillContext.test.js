import { test } from "node:test";
import assert from "node:assert/strict";
import { chatSkillContext, workbookChatRule } from "./chatSkillContext.js";

const files = (...names) => names.map((name) => ({ name }));

test("Excel and ODS count as data, like CSV and JSON", () => {
  for (const name of ["v.csv", "v.tsv", "v.json", "v.xlsx", "v.ods"]) {
    assert.equal(chatSkillContext(files(name)).hasTabularData, true, name);
  }
  assert.equal(chatSkillContext(files("a.docx", "b.pdf", "c.png")).hasTabularData, false);
});

test("images and audio are not documents to compare", () => {
  assert.deepEqual(chatSkillContext(files("a.pdf", "b.docx", "c.png", "d.mp3")), {
    hasTabularData: false,
    hasPdf: true,
    documentCount: 2,
  });
  assert.deepEqual(chatSkillContext(), { hasTabularData: false, hasPdf: false, documentCount: 0 });
});

test("the spreadsheet rule is brief by default and allows tables for a detailed skill", () => {
  for (const id of [null, "data_analyst"]) assert.match(workbookChatRule(id), /Do not write Markdown tables/);
  for (const id of ["deep_data_analysis", "document_comparison"]) {
    assert.doesNotMatch(workbookChatRule(id), /Do not write Markdown tables/);
    assert.match(workbookChatRule(id), /summary tables/);
  }
});
