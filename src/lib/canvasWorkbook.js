// Spreadsheets sent as attachments open in the Canvas with the original file (sheets, merged cells, formats).
// No dependencies: used by the interface and the tests.
import * as XLSX from "xlsx";

import { extractSpreadsheet } from "./fileExtraction.js";
import { getExtension } from "./fileFormats.js";

/** Extensions that open as a spreadsheet in the Canvas. .csv and .tsv come in as a single sheet. */
export const WORKBOOK_EXTENSIONS = ["xlsx", "ods", "csv", "tsv"];

export const WORKBOOK_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function isWorkbookFile(file) {
  return WORKBOOK_EXTENSIONS.includes(getExtension(file?.name));
}

/** Document title in the Canvas: the file name without the extension. */
export function workbookTitleFromName(name = "") {
  const clean = String(name).replace(/\.[^.]*$/, "").trim();
  return clean || "Planilha";
}

/** Suggested name on export: always .xlsx, even when the source was .csv or .ods. */
export function workbookExportName(title = "") {
  const base = String(title || "planilha")
    .replace(/[\\/:*?"<>|]/g, "-")
    .trim();
  return `${base || "planilha"}.xlsx`;
}

/** Number of sheets in a workbook; 0 when the bytes cannot be read. */
export function sheetCountOf(bytes) {
  try {
    return XLSX.read(bytes, { type: "array" }).SheetNames.length;
  } catch {
    return 0;
  }
}

/** Names of the first row (up to 8 columns), used to say what the sheet holds. */
function headerNames(sheet, range) {
  if (!range) return [];
  const names = [];
  const last = Math.min(range.e.c, range.s.c + 7);
  for (let c = range.s.c; c <= last; c += 1) {
    const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r, c })];
    const value = cell && cell.v !== undefined ? String(cell.v).trim() : "";
    if (value) names.push(value);
  }
  return names;
}

/**
 * File summary for the "View" or "Edit in Canvas" choice: sheets, size and counts.
 * Runs in the browser. Throws an error when the file cannot be read as a spreadsheet.
 */
export function summarizeWorkbook(bytes) {
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: true });
  const sheets = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const range = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]) : null;
    let formulas = 0;
    let filled = 0;
    for (const key of Object.keys(sheet)) {
      if (key.startsWith("!")) continue;
      const cell = sheet[key];
      if (cell.f) formulas += 1;
      if (cell.v !== undefined && cell.v !== "") filled += 1;
    }
    return {
      name,
      headers: headerNames(sheet, range),
      rows: range ? range.e.r - range.s.r + 1 : 0,
      cols: range ? range.e.c - range.s.c + 1 : 0,
      merges: (sheet["!merges"] || []).length,
      formulas,
      filled,
    };
  });
  const lines = sheets.map(
    (s) =>
      `- "${s.name}": ${s.rows} linhas × ${s.cols} colunas${s.headers.length ? ` (colunas: ${s.headers.join(", ")})` : ""}, ${s.filled} células preenchidas, ${s.merges} mesclagens, ${s.formulas} fórmulas`
  );
  const text =
    `Recebi a planilha com ${sheets.length} ${sheets.length === 1 ? "aba" : "abas"}:\n` +
    lines.join("\n") +
    "\n\nVocê quer visualizar a planilha ou editar no Canvas?";
  return { sheets, text };
}

/**
 * Bytes in .xlsx to export. A file that is already .xlsx is output as is; .csv, .tsv and .ods are
 * converted, so the .xlsx download actually opens as a spreadsheet.
 */
export function toXlsxBytes(bytes, name = "") {
  if (getExtension(name) === "xlsx") return bytes;
  const workbook = XLSX.read(bytes, { type: "array" });
  return new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }));
}

/** Canvas support text (sheets as CSV). Used for copying and for the Canvas actions. */
export function contentFromWorkbookBytes(bytes, name = "") {
  if (/\.(csv|tsv)$/i.test(name)) return new TextDecoder().decode(bytes);
  return extractSpreadsheet(bytes);
}
