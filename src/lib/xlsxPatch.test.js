import { test } from "node:test";
import assert from "node:assert/strict";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import * as XLSX from "xlsx";
import { patchSheetXml, patchXlsxCells } from "./xlsxPatch.js";

function makeWorkbook(sheets) {
  const wb = XLSX.utils.book_new();
  for (const [name, aoa] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
  }
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

// Gives A1 a style index, as a file saved by Excel would have, so the test can check it survives.
function withStyledCell(bytes, ref, styleIndex) {
  const files = unzipSync(bytes);
  const path = "xl/worksheets/sheet1.xml";
  const xml = strFromU8(files[path]).replace(new RegExp(`<c r="${ref}"`), `<c r="${ref}" s="${styleIndex}"`);
  files[path] = strToU8(xml);
  return new Uint8Array(zipSync(files));
}

function sheetXml(bytes, path = "xl/worksheets/sheet1.xml") {
  return strFromU8(unzipSync(bytes)[path]);
}

test("patchSheetXml keeps the style of a cell it rewrites", () => {
  const xml = '<worksheet><dimension ref="A1:B1"/><sheetData><row r="1"><c r="A1" s="7" t="s"><v>0</v></c><c r="B1"><v>2</v></c></row></sheetData></worksheet>';
  const out = patchSheetXml(xml, { A1: "novo" }, []);
  assert.match(out, /<c r="A1" s="7" t="inlineStr"><is><t xml:space="preserve">novo<\/t><\/is><\/c>/);
  assert.match(out, /<c r="B1"><v>2<\/v><\/c>/);
});

test("patchSheetXml writes a formula without a cached value and clears cells", () => {
  const xml = '<worksheet><sheetData><row r="2"><c r="B2" s="3"><v>3</v></c><c r="C2"><v>10</v></c></row></sheetData></worksheet>';
  const out = patchSheetXml(xml, { D2: "=B2*C2" }, ["C2"]);
  assert.match(out, /<c r="D2"><f>B2\*C2<\/f><\/c>/);
  assert.match(out, /<c r="C2"\/>/);
  assert.match(out, /<c r="B2" s="3"><v>3<\/v><\/c>/);
});

test("patchSheetXml creates a missing row in order", () => {
  const xml = '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row><row r="3"><c r="A3"><v>3</v></c></row></sheetData></worksheet>';
  const out = patchSheetXml(xml, { A2: "meio" }, []);
  assert.ok(out.indexOf('<row r="2">') > out.indexOf('<row r="1">'));
  assert.ok(out.indexOf('<row r="2">') < out.indexOf('<row r="3">'));
});

test("patchSheetXml handles an empty sheetData", () => {
  const out = patchSheetXml('<worksheet><sheetData/></worksheet>', { A1: 5 }, []);
  assert.match(out, /<c r="A1"><v>5<\/v><\/c>/);
});

test("patchXlsxCells edits one sheet, keeps styles in the file, and reads back in SheetJS", () => {
  const original = withStyledCell(makeWorkbook({ Vendas: [["Produto", "Qtd"], ["Café", 3]], Resumo: [["Mês"]] }), "A1", 4);
  const { bytes, applied, skipped } = patchXlsxCells(original, [
    { name: "Vendas", cells: { C1: "Total", C2: "=B2*2" }, clear: [] },
  ]);
  assert.deepEqual(applied, ["Vendas"]);
  assert.deepEqual(skipped, []);
  const xml = sheetXml(bytes);
  assert.match(xml, /<c r="A1" s="4"/);
  const wb = XLSX.read(bytes, { type: "array", cellFormula: true });
  assert.equal(wb.Sheets.Vendas.C1.v, "Total");
  assert.match(xml, /<c r="C2"><f>B2\*2<\/f><\/c>/);
  assert.equal(wb.Sheets.Vendas.A2.v, "Café");
  assert.equal(wb.Sheets.Resumo.A1.v, "Mês");
});

test("patchXlsxCells reports a sheet name that does not exist", () => {
  const bytes = makeWorkbook({ Vendas: [[1]] });
  const out = patchXlsxCells(bytes, [{ name: "Nada", cells: { A1: 2 }, clear: [] }]);
  assert.deepEqual(out.skipped, ["Nada"]);
  assert.deepEqual(out.applied, []);
});

test("patchXlsxCells removes calcChain so Excel does not need a repair", () => {
  const files = unzipSync(makeWorkbook({ Vendas: [[1]] }));
  files["xl/calcChain.xml"] = strToU8('<calcChain xmlns="x"><c r="A1" i="1"/></calcChain>');
  files["xl/_rels/workbook.xml.rels"] = strToU8(
    strFromU8(files["xl/_rels/workbook.xml.rels"]).replace(
      "</Relationships>",
      '<Relationship Id="rIdCalc" Type="http://x/calcChain" Target="calcChain.xml"/></Relationships>'
    )
  );
  files["[Content_Types].xml"] = strToU8(
    strFromU8(files["[Content_Types].xml"]).replace(
      "</Types>",
      '<Override PartName="/xl/calcChain.xml" ContentType="application/x"/></Types>'
    )
  );
  const bytes = new Uint8Array(zipSync(files));
  const out = unzipSync(patchXlsxCells(bytes, [{ name: "Vendas", cells: { B1: 9 }, clear: [] }]).bytes);
  assert.equal(out["xl/calcChain.xml"], undefined);
  assert.doesNotMatch(strFromU8(out["xl/_rels/workbook.xml.rels"]), /calcChain/);
  assert.doesNotMatch(strFromU8(out["[Content_Types].xml"]), /calcChain/);
});
