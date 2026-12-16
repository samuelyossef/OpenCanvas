import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";

import {
  applyTablesToMarkdown,
  createCanvasWorkbook,
  hasCanvasChart,
  hasCanvasTables,
  workbookBufferToTables,
} from "./canvasSpreadsheet.js";
import { extractMarkdownTables, parseMarkdownTableLines } from "./utils.js";

test("hasCanvasChart detects a chart block so table+chart opens as a document", () => {
  const withChart = '| A | B |\n| - | - |\n| 1 | 2 |\n\n```chart\n{"type":"bar","xKey":"A","series":["B"],"data":[{"A":"x","B":1}]}\n```';
  assert.equal(hasCanvasChart(withChart), true);
  assert.equal(hasCanvasChart("| A | B |\n| - | - |\n| 1 | 2 |"), false);
  assert.equal(hasCanvasChart(""), false);
});

const TWO_TABLES = `
| First | Value |
| --- | --- |
| A | 1 |

Texto entre tabelas.

| Second | Value |
| --- | --- |
| B | 2 |
`;

function readWorkbook(content, title) {
  const buffer = createCanvasWorkbook(content, title);
  assert.ok(buffer instanceof ArrayBuffer);
  return XLSX.read(buffer, { type: "array" });
}

test("detects tables in mixed canvas content", () => {
  assert.equal(
    hasCanvasTables("Texto\n\n| A | B |\n| --- | --- |\n| 1 | 2 |"),
    true
  );
  assert.equal(hasCanvasTables("Somente texto"), false);
});

test("ignores markdown tables inside fenced code blocks", () => {
  const content = "```md\n| A | B |\n| --- | --- |\n| 1 | 2 |\n```";
  assert.equal(hasCanvasTables(content), false);
  assert.equal(createCanvasWorkbook(content), null);
});

test("round-trips empty and special-character cells", () => {
  const content = `
| **Métrica** | Observação | Vazio |
| --- | --- | --- |
| **Receita** | A & B <Q1> | |
| Ação | Çoração ão | restante |
`;
  const workbook = readWorkbook(content, "Relatório");
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: false,
    defval: "",
  });

  assert.deepEqual(rows, [
    ["Métrica", "Observação", "Vazio"],
    ["Receita", "A & B <Q1>", ""],
    ["Ação", "Çoração ão", "restante"],
  ]);
});

test("keeps formula-like cells as literal strings", () => {
  const content = `
| A | B | C | D |
| --- | --- | --- | --- |
| =1+1 | +1 | -1 | @texto |
`;
  const workbook = readWorkbook(content);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  for (const [address, expected] of [
    ["A2", "=1+1"],
    ["B2", "+1"],
    ["C2", "-1"],
    ["D2", "@texto"],
  ]) {
    assert.equal(sheet[address].t, "s");
    assert.equal(sheet[address].v, expected);
    assert.equal(sheet[address].f, undefined);
  }
});

test("sanitizes and deduplicates sheet names", () => {
  const sanitized = readWorkbook(TWO_TABLES, "Receita/2026");
  assert.equal(sanitized.SheetNames[0], "Receita-2026");

  const duplicated = readWorkbook(TWO_TABLES, "Tabela 2");
  assert.deepEqual(duplicated.SheetNames, ["Tabela 2", "Tabela 2 (2)"]);

  const longTitle = readWorkbook(
    TWO_TABLES,
    "Relatório/Anual/De/Receitas/Com/Corte/De/Nome"
  );
  for (const name of longTitle.SheetNames) {
    assert.ok(name.length <= 31);
    assert.doesNotMatch(name, /[\[\]:*?/\\]/);
  }
  assert.ok(longTitle.SheetNames[0].startsWith("Relatório-Anual"));
});

test("creates one worksheet per markdown table and preserves order", () => {
  const workbook = readWorkbook(TWO_TABLES, "Relatório");
  assert.deepEqual(workbook.SheetNames, ["Relatório", "Tabela 2"]);

  const firstRows = XLSX.utils.sheet_to_json(
    workbook.Sheets[workbook.SheetNames[0]],
    { header: 1 }
  );
  const secondRows = XLSX.utils.sheet_to_json(
    workbook.Sheets[workbook.SheetNames[1]],
    { header: 1 }
  );

  assert.deepEqual(firstRows, [["First", "Value"], ["A", "1"]]);
  assert.deepEqual(secondRows, [["Second", "Value"], ["B", "2"]]);
});

test("splits table rows on unescaped pipes only", () => {
  const parsed = parseMarkdownTableLines([
    "| A\\|B | C |",
    "| --- | --- |",
    "| x\\|y | z |",
  ]);
  assert.deepEqual(parsed.headers, ["A|B", "C"]);
  assert.deepEqual(parsed.rows, [["x|y", "z"]]);
});

test("reads edited cells from an exported workbook snapshot", () => {
  const buffer = createCanvasWorkbook("| A | B |\n| --- | --- |\n| 1 | 2 |");
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  sheet.B2 = { t: "s", v: "editado" };
  const snapshot = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  assert.deepEqual(workbookBufferToTables(snapshot), [
    { headers: ["A", "B"], rows: [["1", "editado"]] },
  ]);
});

test("replaces only the matching table blocks", () => {
  const content = [
    "Introdução preservada.",
    "",
    "| A | B |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
    "Texto do meio.",
    "",
    "| C | D |",
    "| ---: | --- |",
    "| 3 | 4 |",
    "",
    "Conclusão preservada.",
  ].join("\n");
  const next = applyTablesToMarkdown(content, [
    { headers: ["A", "B"], rows: [["1", "25"]] },
    { headers: ["C", "D"], rows: [["3", "4"]] },
  ]);
  assert.match(next, /Introdução preservada\./);
  assert.match(next, /Texto do meio\./);
  assert.match(next, /Conclusão preservada\./);
  assert.match(next, /\| A \| B \|\n\| --- \| --- \|\n\| 1 \| 25 \|/);
  assert.match(next, /\| C \| D \|\n\| ---: \| --- \|\n\| 3 \| 4 \|/);
  assert.equal(next.indexOf("Texto do meio.") < next.indexOf("| C | D |"), true);
});

test("preserves inline markdown of untouched cells", () => {
  const content = [
    "| **Métrica** | Link |",
    "| --- | --- |",
    "| **Receita** | [fonte](https://exemplo.com) |",
  ].join("\n");
  const next = applyTablesToMarkdown(content, [
    {
      headers: ["Métrica", "Link"],
      rows: [["Receita", "[fonte](https://exemplo.com)"]],
    },
  ]);
  assert.match(next, /\*\*Métrica\*\*/);
  assert.match(next, /\*\*Receita\*\*/);
  assert.match(next, /\[fonte\]\(https:\/\/exemplo\.com\)/);
});

test("round-trips pipes through markdown", () => {
  const next = applyTablesToMarkdown(
    "| A | Z |\n| --- | --- |\n| 1 | 2 |",
    [{ headers: ["A|B", "Z"], rows: [["x|y", "2"]] }]
  );
  assert.match(next, /\\\|/);
  const parsed = parseMarkdownTableLines(next.split("\n"));
  assert.deepEqual(parsed.headers, ["A|B", "Z"]);
  assert.deepEqual(parsed.rows, [["x|y", "2"]]);
});

test("appends extra sheets and leaves unmatched tables intact", () => {
  const content =
    "| A | X |\n| --- | --- |\n| 1 | 2 |\n\n| B | Y |\n| --- | --- |\n| 3 | 4 |";
  const appended = applyTablesToMarkdown(content, [
    { headers: ["A", "X"], rows: [["1", "2"]] },
    { headers: ["B", "Y"], rows: [["3", "4"]] },
    { headers: ["Nova", "Z"], rows: [["5", "6"]] },
  ]);
  assert.match(appended, /\| Nova \| Z \|\n\| --- \| --- \|\n\| 5 \| 6 \|/);

  const intact = applyTablesToMarkdown(content, [
    { headers: ["A", "X"], rows: [["9", "9"]] },
  ]);
  assert.match(intact, /\| B \| Y \|\n\| --- \| --- \|\n\| 3 \| 4 \|/);
});

test("drops trailing empty rows and columns from a snapshot", () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["A", "B", "", ""],
    ["1", "2", "", ""],
    ["", "", "", ""],
  ]);
  XLSX.utils.book_append_sheet(workbook, sheet, "Tabela");
  const snapshot = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  assert.deepEqual(workbookBufferToTables(snapshot), [
    { headers: ["A", "B"], rows: [["1", "2"]] },
  ]);
});

test("leaves content unchanged when there are no tables to apply", () => {
  const content = "Somente texto.";
  assert.equal(applyTablesToMarkdown(content, []), content);
});

test("keeps alignments and inline markdown when the column count changes", () => {
  const content = [
    "| **Métrica** | Valor |",
    "| :--- | ---: |",
    "| **Receita** | [fonte](https://exemplo.com) |",
  ].join("\n");
  const next = applyTablesToMarkdown(content, [
    {
      headers: ["Métrica", "Valor", "Nova"],
      rows: [["Receita", "fonte (https://exemplo.com)", "42"]],
    },
  ]);
  assert.match(next, /^\| \*\*Métrica\*\* \| Valor \| Nova \|$/m);
  assert.match(next, /^\| --- \| ---: \| --- \|$/m);
  assert.match(next, /^\| \*\*Receita\*\* \| \[fonte\]\(https:\/\/exemplo\.com\) \| 42 \|$/m);
});

test("treats an unclosed code fence like extractMarkdownTables", () => {
  const content = "```js\n| A | B |\n| --- | --- |\n| 1 | 2 |\n";
  assert.equal(extractMarkdownTables(content).length, 1);
  const next = applyTablesToMarkdown(content, [
    { headers: ["A", "B"], rows: [["1", "editado"]] },
  ]);
  assert.equal((next.match(/\| A \| B \|/g) || []).length, 1);
  assert.match(next, /\| 1 \| editado \|/);
});

test("parses a trailing escaped pipe as part of the last cell", () => {
  const parsed = parseMarkdownTableLines([
    "| A | B\\|",
    "| --- | --- |",
    "| 1 | x |",
  ]);
  assert.deepEqual(parsed.headers, ["A", "B|"]);
});

test("keeps CRLF line endings when rewriting tables", () => {
  const content = "Texto.\r\n\r\n| A | B |\r\n| --- | --- |\r\n| 1 | 2 |\r\n";
  const next = applyTablesToMarkdown(content, [
    { headers: ["A", "B"], rows: [["1", "3"]] },
  ]);
  assert.equal(next.includes("\n") && !next.includes("\r\n"), false);
  assert.match(next, /\| 1 \| 3 \|\r\n/);
});
