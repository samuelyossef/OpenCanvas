// Edits an open spreadsheet from the Canvas chat. The sheets become JSON for the model (A1 origin,
// formulas as "=..."), and the model's reply is written back into the same file: sheets it does not
// mention keep everything they had. No dependencies beyond SheetJS, so the tests can import it.
import * as XLSX from "xlsx";

/** Edits from the chat only work on sheets up to this size; larger sheets are edited in the grid. */
export const MAX_EDIT_ROWS = 400;
export const MAX_EDIT_COLS = 26;

/** Suffix of the stored copy kept before each chat edit, used by "undo". */
export const PREVIOUS_SUFFIX = "#anterior";

/**
 * Reads the workbook as JSON: one entry per sheet, rows from A1 to the last used cell.
 * Sheets larger than the limit are marked `truncated` and are not edited from the chat.
 */
export function workbookToEditableJson(bytes) {
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: true, cellDates: false });
  const sheets = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const range = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]) : { s: { r: 0, c: 0 }, e: { r: -1, c: -1 } };
    const lastRow = Math.min(range.e.r, MAX_EDIT_ROWS - 1);
    const lastCol = Math.min(range.e.c, MAX_EDIT_COLS - 1);
    const rows = [];
    for (let r = 0; r <= lastRow; r += 1) {
      const row = [];
      for (let c = 0; c <= lastCol; c += 1) {
        row.push(cellToJson(sheet[XLSX.utils.encode_cell({ r, c })]));
      }
      rows.push(row);
    }
    const truncated = range.e.r >= MAX_EDIT_ROWS || range.e.c >= MAX_EDIT_COLS;
    return { name, rows: trimRows(rows), truncated };
  });
  return { sheets };
}

function cellToJson(cell) {
  if (!cell) return "";
  if (cell.f) return `=${cell.f}`;
  if (cell.v === undefined || cell.v === null) return "";
  if (cell.t === "d") return cell.w ?? String(cell.v);
  return cell.v;
}

// Drops trailing empty rows and columns so the JSON stays short.
function trimRows(rows) {
  const trimmed = rows.map((row) => {
    const copy = [...row];
    while (copy.length && copy[copy.length - 1] === "") copy.pop();
    return copy;
  });
  while (trimmed.length && trimmed[trimmed.length - 1].length === 0) trimmed.pop();
  return trimmed;
}

/** System instruction for the workbook editing turn in the Canvas chat. */
export function workbookSystemPrompt() {
  return `Você está editando uma PLANILHA aberta no Canvas. A planilha atual vem como JSON: cada aba tem "nome" e "linhas" (matriz a partir de A1; texto que começa com "=" é fórmula).
Responda SEMPRE com um JSON válido, sem texto fora dele, no formato:
{"resposta":"mensagem curta para o chat do Canvas","planilha":{"abas":[{"nome":"nome exato da aba","linhas":[[...],[...]]}]} ou null}
Regras:
- Use "planilha" só quando o usuário pedir uma alteração real. Para perguntas ou explicações, use "planilha": null.
- Envie apenas as abas que mudaram, sempre com a matriz COMPLETA da aba (todas as linhas, a partir de A1).
- Mantenha as abas, fórmulas e valores que o pedido não mencionar. Não invente dados.
- Para criar uma aba nova, use um nome que não exista na planilha.
- Para colunas novas, acrescente valores à direita das existentes; para linhas novas, abaixo.`;
}

/**
 * Reads the model's reply. Returns { chat, edit } where edit is { sheets: [{ name, rows }] } or null.
 * A reply that is not valid JSON is shown as chat text and changes nothing.
 */
export function parseWorkbookReply(text = "") {
  const json = extractJson(text);
  if (!json) return { chat: String(text).trim() || null, edit: null };
  const chat = typeof json.resposta === "string" && json.resposta.trim() ? json.resposta.trim() : null;
  const abas = Array.isArray(json.planilha?.abas) ? json.planilha.abas : [];
  const sheets = abas
    .filter((a) => a && typeof a.nome === "string" && Array.isArray(a.linhas) && a.linhas.every(Array.isArray))
    .map((a) => ({ name: a.nome, rows: a.linhas }));
  return { chat, edit: sheets.length ? { sheets } : null };
}

function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Writes the edit into the workbook bytes. Sheets not in the edit are copied as they were.
 * Sheets in `skipNames` (too large to edit from the chat) are left untouched and reported.
 * Returns { bytes, applied, skipped }.
 */
export function applyWorkbookEdit(bytes, edit, skipNames = new Set()) {
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: true });
  const applied = [];
  const skipped = [];
  for (const { name, rows } of edit.sheets) {
    if (skipNames.has(name)) {
      skipped.push(name);
      continue;
    }
    const sheet = buildSheet(rows);
    if (workbook.Sheets[name]) {
      // Keeps merges, column widths and row heights of the existing sheet.
      const old = workbook.Sheets[name];
      for (const key of Object.keys(old)) {
        if (!key.startsWith("!")) delete old[key];
      }
      Object.assign(old, sheet.cells);
      old["!ref"] = sheet["!ref"];
    } else {
      workbook.SheetNames.push(name);
      workbook.Sheets[name] = sheet.sheet;
    }
    applied.push(name);
  }
  const out = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return { bytes: new Uint8Array(out), applied, skipped };
}

function buildSheet(rows) {
  const cells = {};
  let width = 0;
  rows.forEach((row, r) => {
    width = Math.max(width, row.length);
    row.forEach((value, c) => {
      const cell = toCell(value);
      if (cell) cells[XLSX.utils.encode_cell({ r, c })] = cell;
    });
  });
  const ref = rows.length && width ? XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: width - 1 } }) : "A1";
  const sheet = { ...cells, "!ref": ref };
  return { cells, "!ref": ref, sheet };
}

function toCell(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return { t: "n", v: value };
  if (typeof value === "boolean") return { t: "b", v: value };
  const text = String(value);
  if (text.length > 1 && text.startsWith("=")) return { t: "n", f: text.slice(1) };
  return { t: "s", v: text };
}
