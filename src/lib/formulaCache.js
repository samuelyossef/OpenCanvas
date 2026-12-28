// Stores the computed value of simple formulas in a spreadsheet, so every viewer shows numbers instead
// of empty cells. Covers numbers, cell references, + - * / with parentheses, and SUM over a range.
// Formulas outside that set are left as they are (no value is written for them).
import * as XLSX from "xlsx";
import { strFromU8, unzipSync } from "fflate";
import { patchXlsxCells, sheetPathsByName } from "./xlsxPatch.js";

/** Values of the formula cells in the workbook, by sheet name and address. Unknown formulas are omitted. */
export function computeFormulaValues(bytes) {
  const result = {};
  for (const [name, sheet] of formulaSheets(bytes)) {
    const memo = new Map();
    const values = {};
    for (const address of Object.keys(sheet.formulas)) {
      const value = evaluateCell(sheet.cells, address, memo, new Set());
      if (value !== null) values[address] = value;
    }
    result[name] = values;
  }
  return result;
}

/**
 * Returns the bytes with a computed value stored in each formula cell.
 * Files with shared formulas are returned unchanged: rewriting the master cell of a shared formula would
 * break the cells that refer to it.
 */
export function withFormulaValues(bytes) {
  const files = unzipSync(bytes);
  const hasSharedFormulas = Object.keys(files).some(
    (path) => /^xl\/worksheets\/[^/]+\.xml$/.test(path) && strFromU8(files[path]).includes('t="shared"')
  );
  if (hasSharedFormulas) return bytes;
  const values = computeFormulaValues(bytes);
  const edits = [];
  for (const [name, sheet] of formulaSheets(bytes)) {
    const cells = {};
    const cached = {};
    for (const [address, value] of Object.entries(values[name] || {})) {
      cells[address] = `=${sheet.formulas[address]}`;
      cached[address] = value;
    }
    if (Object.keys(cells).length) edits.push({ name, cells, clear: [], cached });
  }
  if (!edits.length) return bytes;
  return patchXlsxCells(bytes, edits).bytes;
}

// SheetJS drops formula cells whose stored result is empty (as in planilha-teste.xlsx), so the formulas
// are read from the sheet XML. The other values come from SheetJS.
function formulaSheets(bytes) {
  const files = unzipSync(bytes);
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: true });
  const paths = sheetPathsByName(strFromU8(files["xl/workbook.xml"]), strFromU8(files["xl/_rels/workbook.xml.rels"]));
  const sheets = new Map();
  for (const name of workbook.SheetNames) {
    const cells = { ...workbook.Sheets[name] };
    const formulas = {};
    const path = paths.get(name);
    const xml = path && files[path] ? strFromU8(files[path]) : "";
    for (const [, address, text] of xml.matchAll(/<c r="([A-Z]+\d+)"[^>]*>\s*<f>([^<]*)<\/f>/g)) {
      formulas[address] = unescapeXml(text);
      cells[address] = { f: formulas[address] };
    }
    sheets.set(name, { cells, formulas });
  }
  return sheets;
}

function unescapeXml(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function evaluateCell(cells, address, memo, stack) {
  if (memo.has(address)) return memo.get(address);
  if (stack.has(address)) return null; // circular reference
  const cell = cells[address];
  if (!cell) return 0;
  if (!cell.f) return numericValue(cell);
  stack.add(address);
  const value = evaluateFormula(
    cell.f,
    (ref) => evaluateCell(cells, ref, memo, stack),
    (range) => rangeCells(range).map((ref) => evaluateCell(cells, ref, memo, stack))
  );
  stack.delete(address);
  memo.set(address, value);
  return value;
}

function numericValue(cell) {
  if (typeof cell.v === "number" && Number.isFinite(cell.v)) return cell.v;
  if (typeof cell.v === "boolean") return cell.v ? 1 : 0;
  if (cell.v === undefined || cell.v === null || cell.v === "") return 0;
  return null; // text does not take part in arithmetic
}

const TOKEN = /\s*(\d+(?:\.\d+)?|[A-Z]{1,3}\d+:[A-Z]{1,3}\d+|[A-Z]{1,3}\d+|SUM|[()+\-*/,])/y;

function tokenize(formula) {
  const tokens = [];
  TOKEN.lastIndex = 0;
  let pos = 0;
  while (pos < formula.length) {
    TOKEN.lastIndex = pos;
    const match = TOKEN.exec(formula);
    if (!match) {
      if (/^\s*$/.test(formula.slice(pos))) break;
      return null;
    }
    tokens.push(match[1]);
    pos = TOKEN.lastIndex;
  }
  return tokens;
}

// Recursive descent over: expr := term (('+'|'-') term)*; term := factor (('*'|'/') factor)*;
// factor := number | ref | SUM(range) | '(' expr ')' | '-' factor.
function evaluateFormula(formula, refValue, rangeValues) {
  const tokens = tokenize(formula);
  if (!tokens || tokens.length === 0) return null;
  let i = 0;
  const peek = () => tokens[i];
  const take = () => tokens[i++];
  const fail = () => {
    throw new Error("unsupported");
  };

  function factor() {
    const tok = take();
    if (tok === undefined) fail();
    if (tok === "-") return -factor();
    if (tok === "(") {
      const v = expr();
      if (take() !== ")") fail();
      return v;
    }
    if (/^\d/.test(tok)) return Number(tok);
    if (tok === "SUM") {
      if (take() !== "(") fail();
      let total = 0;
      for (;;) {
        const arg = take();
        if (arg === undefined) fail();
        if (arg.includes(":")) total += sumNumbers(rangeValues(arg));
        else total += numberOrFail(refValue(arg));
        const sep = take();
        if (sep === ")") return total;
        if (sep !== ",") fail();
      }
    }
    if (/^[A-Z]{1,3}\d+$/.test(tok)) return numberOrFail(refValue(tok));
    fail();
    return 0;
  }
  function term() {
    let v = factor();
    while (peek() === "*" || peek() === "/") {
      const op = take();
      const rhs = factor();
      if (op === "/") {
        if (rhs === 0) fail();
        v /= rhs;
      } else v *= rhs;
    }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === "+" || peek() === "-") {
      const op = take();
      const rhs = term();
      v = op === "+" ? v + rhs : v - rhs;
    }
    return v;
  }

  try {
    const value = expr();
    if (i !== tokens.length) return null;
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function numberOrFail(value) {
  if (value === null || value === undefined) throw new Error("unsupported");
  return value;
}

function sumNumbers(values) {
  return values.reduce((total, v) => total + (v === null || v === undefined ? 0 : v), 0);
}

function rangeCells(range) {
  const [start, end] = range.split(":").map((ref) => XLSX.utils.decode_cell(ref));
  const out = [];
  for (let r = start.r; r <= end.r; r += 1) {
    for (let c = start.c; c <= end.c; c += 1) out.push(XLSX.utils.encode_cell({ r, c }));
  }
  return out;
}

/** Like withFormulaValues, but returns the original bytes if the file cannot be read. */
export function withFormulaValuesSafe(bytes) {
  try {
    return withFormulaValues(bytes);
  } catch {
    return bytes;
  }
}
