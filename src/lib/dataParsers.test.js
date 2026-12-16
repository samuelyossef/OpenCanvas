import test from "node:test";
import assert from "node:assert/strict";
import {
  buildChartConfigFromTable,
  extractMarkdownTables,
  parseChartBlock,
  parseChartFence,
  parseCsvToTable,
  parseJsonToTable,
  parseSortableNumber,
  parseXmlToTable,
  replaceChatBlock,
  splitChatContent,
  tableToCsv,
} from "./dataParsers.js";

test("parseSortableNumber reads pt-BR and en numbers, monetary and percent values", () => {
  assert.equal(parseSortableNumber("R$ 1.234,56"), 1234.56);
  assert.equal(parseSortableNumber("-R$ 1.000,50"), -1000.5);
  assert.equal(parseSortableNumber("45%"), 45);
  assert.equal(parseSortableNumber("1.5"), 1.5);
  assert.equal(parseSortableNumber("3.14"), 3.14);
  assert.equal(parseSortableNumber("1.234"), 1234);
  assert.equal(parseSortableNumber("**12**"), 12);
  assert.equal(parseSortableNumber("1,234,567"), null);
  assert.equal(parseSortableNumber("abc"), null);
  assert.equal(parseSortableNumber(""), null);
});

test("splitChatContent turns a markdown table into a table segment", () => {
  const text = "Antes\n\n| Nome | Valor |\n| --- | ---: |\n| A | 1 |\n| B | 2 |\n\nDepois";
  const segments = splitChatContent(text);
  assert.deepEqual(
    segments.map((s) => s.type),
    ["text", "table", "text"]
  );
  const [, table] = segments;
  assert.deepEqual(table.table.headers, ["Nome", "Valor"]);
  assert.deepEqual(table.table.alignments, ["left", "right"]);
  assert.deepEqual(table.table.rows, [
    ["A", "1"],
    ["B", "2"],
  ]);
});

test("tables inside ordinary code fences are not extracted", () => {
  const text = "```\n| a | b |\n| - | - |\n| 1 | 2 |\n```";
  assert.equal(extractMarkdownTables(text).length, 0);
  assert.equal(splitChatContent(text)[0].type, "text");
});

test("extractMarkdownTables numbers each table", () => {
  const text = "| a | x |\n| - | - |\n| 1 | 9 |\n\ntexto\n\n| b | y |\n| - | - |\n| 2 | 8 |";
  const tables = extractMarkdownTables(text);
  assert.equal(tables.length, 2);
  assert.deepEqual([tables[0].index, tables[1].index], [1, 2]);
  assert.equal(tables[0].csv, "a,x\n1,9");
});

test("valid chart block becomes a chart segment", () => {
  const text = [
    "Veja:",
    "```chart",
    JSON.stringify({
      type: "line",
      title: "Vendas",
      xKey: "Mês",
      series: ["Receita"],
      data: [
        { Mês: "Jan", Receita: 10 },
        { Mês: "Fev", Receita: 20 },
      ],
    }),
    "```",
  ].join("\n");
  const segments = splitChatContent(text);
  assert.equal(segments[1].type, "chart");
  assert.equal(segments[1].config.type, "line");
  assert.deepEqual(segments[1].config.series, ["Receita"]);
  assert.equal(segments[1].config.data.length, 2);
});

test("invalid chart JSON keeps the message intact as text", () => {
  const text = "```chart\n{ isto não é json\n```\n\nFim";
  const segments = splitChatContent(text);
  assert.deepEqual(
    segments.map((s) => s.type),
    ["text", "text"]
  );
  assert.match(segments[0].text, /isto não é json/);
  assert.equal(parseChartBlock("{ quebrado"), null);
  assert.equal(parseChartBlock('{"data": []}'), null);
  assert.equal(parseChartBlock("[1,2,3]"), null);
});

test("chart block normalizes unknown types, drops bad series and caps data", () => {
  const data = Array.from({ length: 500 }, (_, i) => ({ k: `r${i}`, v: i }));
  const config = parseChartBlock(JSON.stringify({ type: "radar", series: ["v", "nope", "k"], data }));
  assert.equal(config.type, "bar");
  assert.deepEqual(config.series, ["v"]);
  assert.equal(config.data.length, 200);
});

test("tableToCsv protects against CSV injection but keeps negative numbers", () => {
  const csv = tableToCsv(["A", "B"], [
    ["=HYPERLINK(\"x\")", "-3"],
    ["@cmd", "+5"],
  ]);
  assert.equal(csv.split("\n")[1], "\"'=HYPERLINK(\"\"x\"\")\",-3");
  assert.equal(csv.split("\n")[2], "'@cmd,'+5");
});

test("CSV parser handles quoted delimiters and detects semicolons", () => {
  const table = parseCsvToTable('Nome;Valor\n"Silva; Ana";10\nBruno;20');
  assert.deepEqual(table.headers, ["Nome", "Valor"]);
  assert.deepEqual(table.rows[0], ["Silva; Ana", "10"]);
  assert.equal(parseCsvToTable("so_cabecalho"), null);
});

test("JSON parser accepts arrays and nested arrays of objects", () => {
  const direct = parseJsonToTable('[{"a":1,"b":"x"},{"a":2,"c":true}]');
  assert.deepEqual(direct.headers, ["a", "b", "c"]);
  assert.deepEqual(direct.rows[1], ["2", "", "true"]);
  const nested = parseJsonToTable('{"meta":1,"items":[{"id":7}]}');
  assert.deepEqual(nested.headers, ["id"]);
  assert.equal(parseJsonToTable("{quebrado"), null);
});

test("XML parser returns null outside the browser (no DOMParser)", () => {
  assert.equal(parseXmlToTable("<a><b/></a>"), null);
});

test("buildChartConfigFromTable uses the first text column as x axis", () => {
  const table = {
    headers: ["Trimestre", "Receita", "Custos"],
    rows: [
      ["Q1", "142000", "68000"],
      ["Q2", "189500", "79200"],
    ],
  };
  const config = buildChartConfigFromTable(table, "Teste");
  assert.equal(config.xKey, "Trimestre");
  assert.deepEqual(config.series, ["Receita", "Custos"]);
  assert.equal(config.data[1].Receita, 189500);
});

test("chart JSON tolerates trailing commas and // comment lines", () => {
  const raw = '// gráfico de teste\n{"type":"bar","title":"T","xKey":"k","series":["v"],"data":[{"k":"a","v":1},{"k":"b","v":2},],}';
  const config = parseChartBlock(raw);
  assert.ok(config);
  assert.equal(config.data.length, 2);
  assert.deepEqual(config.series, ["v"]);
});

test("a json fence becomes a chart only when it has a chart shape", () => {
  const chart = '```json\n{"type":"pie","xKey":"k","series":["v"],"data":[{"k":"a","v":1}]}\n```';
  assert.equal(splitChatContent(chart)[0].type, "chart");
  const plain = '```json\n{"nome":"Ana","idade":30}\n```';
  assert.equal(splitChatContent(plain)[0].type, "text");
});

test("chart JSON tolerates // comments at the end of a line, outside strings", () => {
  const raw = '{"type":"bar","xKey":"k","series":["v"],"data":[\n  {"k":"a, b","v":1}, // primeira\n  {"k":"http://x","v":2} // segunda\n]}';
  const config = parseChartBlock(raw);
  assert.ok(config, "should parse");
  assert.equal(config.data[0].k, "a, b");
  assert.equal(config.data[1].k, "http://x");
});

test("parseChartFence accepts chart and chart-shaped json only", () => {
  assert.ok(parseChartFence("chart", '{"data":[{"a":1}]}'));
  assert.ok(parseChartFence("json", '{"type":"pie","data":[{"a":1}]}'));
  assert.equal(parseChartFence("json", '{"nome":"x"}'), null);
  assert.equal(parseChartFence("js", '{"type":"bar","data":[{"a":1}]}'), null);
});

test("replaceChatBlock edits one table and keeps text and the chart block", () => {
  const text = [
    "Intro",
    "",
    "| A | B |",
    "| --- | ---: |",
    "| x | 1 |",
    "",
    "```chart",
    '{"type":"bar","title":"T","xKey":"A","series":["B"],"data":[{"A":"x","B":1}]}',
    "```",
    "",
    "| C | D |",
    "| --- | --- |",
    "| y | 2 |",
  ].join("\n");
  const out = replaceChatBlock(text, 0, { type: "table", headers: ["A", "B"], rows: [["x", "9"], ["z", "3"]], alignments: ["left", "right"] });
  const segments = splitChatContent(out);
  const tables = segments.filter((s) => s.type === "table");
  const charts = segments.filter((s) => s.type === "chart");
  assert.equal(tables.length, 2);
  assert.deepEqual(tables[0].table.rows, [["x", "9"], ["z", "3"]]);
  assert.deepEqual(tables[1].table.rows, [["y", "2"]]);
  assert.equal(charts.length, 1);
  assert.equal(charts[0].config.title, "T");
  assert.ok(out.startsWith("Intro"));
});

test("replaceChatBlock rewrites a chart block from its config", () => {
  const text = '```chart\n{"type":"bar","xKey":"A","series":["B"],"data":[{"A":"x","B":1}]}\n```';
  const out = replaceChatBlock(text, 0, {
    type: "chart",
    config: { type: "line", title: "Novo", xKey: "A", series: ["B"], data: [{ A: "x", B: 5 }] },
  });
  const [seg] = splitChatContent(out);
  assert.equal(seg.type, "chart");
  assert.equal(seg.config.title, "Novo");
  assert.equal(seg.config.type, "line");
  assert.equal(seg.config.data[0].B, 5);
});
