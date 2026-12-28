// Edits an open spreadsheet from the Canvas chat. The model sees each sheet as a map of cell addresses
// ("A1" -> value, formulas as "=..."), and answers with the cells to change. Cells are addressed by
// reference, not by row position, so a value cannot shift into a neighbouring column. Cells and sheets
// the reply does not mention keep what they had.
import * as XLSX from "xlsx";
import { patchXlsxCells } from "./xlsxPatch.js";
import { withFormulaValuesSafe } from "./formulaCache.js";

/** Edits from the chat only work on sheets up to this size; larger sheets are edited in the grid. */
export const MAX_EDIT_ROWS = 400;
export const MAX_EDIT_COLS = 26;

/** Suffix of the stored copy kept before each chat edit, used by "undo". */
export const PREVIOUS_SUFFIX = "#anterior";

const REF = /^[A-Z]{1,3}[1-9]\d*$/;

/**
 * Reads the workbook for the model: per sheet, the non-empty cells keyed by address.
 * Sheets larger than the limit are marked `truncated` and are not edited from the chat.
 */
export function workbookToEditableJson(bytes) {
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: true });
  const sheets = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const range = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]) : null;
    const cells = {};
    if (range) {
      const lastRow = Math.min(range.e.r, MAX_EDIT_ROWS - 1);
      const lastCol = Math.min(range.e.c, MAX_EDIT_COLS - 1);
      for (let r = 0; r <= lastRow; r += 1) {
        for (let c = 0; c <= lastCol; c += 1) {
          const address = XLSX.utils.encode_cell({ r, c });
          const value = cellToJson(sheet[address]);
          if (value !== "") cells[address] = value;
        }
      }
    }
    const truncated = Boolean(range) && (range.e.r >= MAX_EDIT_ROWS || range.e.c >= MAX_EDIT_COLS);
    return { name, cells, truncated };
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

/** System instruction for the workbook editing turn in the Canvas chat. */
export function workbookSystemPrompt() {
  return `Você está editando uma PLANILHA aberta no Canvas. Cada aba vem como "celulas": um objeto em que a chave é o endereço (A1, B2, ...) e o valor é o conteúdo; texto que começa com "=" é fórmula.
Responda SEMPRE com um JSON válido, sem texto fora dele, no formato:
{"resposta":"mensagem curta para o chat do Canvas","planilha":{"abas":[{"nome":"nome exato da aba","celulas":{"D1":"Total","D2":"=B2*C2"},"apagar":["E1"]}]} ou null}
Regras:
- Use "planilha" só quando o usuário pedir uma alteração real. Para perguntas ou explicações, use "planilha": null.
- Em "celulas", envie só as células que devem ser escritas ou alteradas, sempre pelo endereço exato. Não reescreva células que não mudam.
- Para apagar uma célula, coloque o endereço em "apagar".
- Não crie abas novas: use somente as abas que já existem.
- Para colunas novas, use as letras seguintes às existentes na mesma linha. Não mova valores de coluna.
- Mantenha as abas, fórmulas e valores que o pedido não mencionar. Não invente dados.`;
}

/**
 * Reads the model's reply. Returns { chat, edit } where edit is
 * { sheets: [{ name, cells: {ref: value}, clear: [ref] }] } or null.
 * A reply that is not valid JSON is shown as chat text and changes nothing.
 */
export function parseWorkbookReply(text = "") {
  const json = extractJson(text);
  if (!json) return { chat: String(text).trim() || null, edit: null };
  const chat = typeof json.resposta === "string" && json.resposta.trim() ? json.resposta.trim() : null;
  const abas = Array.isArray(json.planilha?.abas) ? json.planilha.abas : [];
  const sheets = abas
    .filter((a) => a && typeof a.nome === "string" && a.celulas && typeof a.celulas === "object" && !Array.isArray(a.celulas))
    .map((a) => ({
      name: a.nome,
      cells: Object.fromEntries(
        Object.entries(a.celulas).filter(([ref, value]) => REF.test(ref) && isCellValue(value))
      ),
      clear: (Array.isArray(a.apagar) ? a.apagar : []).filter((ref) => typeof ref === "string" && REF.test(ref)),
    }))
    .filter((s) => Object.keys(s.cells).length || s.clear.length);
  return { chat, edit: sheets.length ? { sheets } : null };
}

function isCellValue(value) {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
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
 * Writes the edit into the workbook bytes, cell by cell, keeping styles and every other sheet.
 * Sheets in `skipNames` (too large to edit from the chat) are left untouched and listed in `skipped`.
 * Sheets that do not exist in the file are listed in `missing`; they are not created.
 * Returns { bytes, applied, skipped, missing }.
 */
export function applyWorkbookEdit(bytes, edit, skipNames = new Set()) {
  const skipped = edit.sheets.filter((s) => skipNames.has(s.name)).map((s) => s.name);
  const edits = edit.sheets.filter((s) => !skipNames.has(s.name));
  const patched = patchXlsxCells(bytes, edits);
  // Formulas written by the model have no stored result yet; store them so every viewer shows numbers.
  return { bytes: withFormulaValuesSafe(patched.bytes), applied: patched.applied, skipped, missing: patched.skipped };
}
