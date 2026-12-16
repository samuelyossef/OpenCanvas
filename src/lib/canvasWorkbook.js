// Planilhas enviadas como anexo abrem no Canvas com o arquivo original (abas, mesclagens, formatos).
// Sem dependências: usado pela interface e pelos testes.
import * as XLSX from "xlsx";

import { extractSpreadsheet } from "./fileExtraction.js";
import { getExtension } from "./fileFormats.js";

/** Extensões que abrem como planilha no Canvas. .csv e .tsv entram como uma aba só. */
export const WORKBOOK_EXTENSIONS = ["xlsx", "ods", "csv", "tsv"];

export const WORKBOOK_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function isWorkbookFile(file) {
  return WORKBOOK_EXTENSIONS.includes(getExtension(file?.name));
}

/** Título do documento no Canvas: o nome do arquivo sem a extensão. */
export function workbookTitleFromName(name = "") {
  const clean = String(name).replace(/\.[^.]*$/, "").trim();
  return clean || "Planilha";
}

/** Nome sugerido ao exportar: sempre .xlsx, mesmo quando a origem foi .csv ou .ods. */
export function workbookExportName(title = "") {
  const base = String(title || "planilha")
    .replace(/[\\/:*?"<>|]/g, "-")
    .trim();
  return `${base || "planilha"}.xlsx`;
}

/**
 * Resumo do arquivo para a escolha "Visualizar" ou "Editar no Canvas": abas, tamanho e contagens.
 * Roda no navegador. Lança erro quando o arquivo não pode ser lido como planilha.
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
      rows: range ? range.e.r - range.s.r + 1 : 0,
      cols: range ? range.e.c - range.s.c + 1 : 0,
      merges: (sheet["!merges"] || []).length,
      formulas,
      filled,
    };
  });
  const lines = sheets.map(
    (s) =>
      `- "${s.name}": ${s.rows} linhas × ${s.cols} colunas, ${s.filled} células preenchidas, ${s.merges} mesclagens, ${s.formulas} fórmulas`
  );
  const text =
    `Recebi a planilha com ${sheets.length} ${sheets.length === 1 ? "aba" : "abas"}:\n` +
    lines.join("\n") +
    "\n\nVocê quer visualizar a planilha ou editar no Canvas?";
  return { sheets, text };
}

/**
 * Bytes em .xlsx para exportar. Arquivo que já é .xlsx sai como está; .csv, .tsv e .ods são
 * convertidos, para que o download com extensão .xlsx abra de fato como planilha.
 */
export function toXlsxBytes(bytes, name = "") {
  if (getExtension(name) === "xlsx") return bytes;
  const workbook = XLSX.read(bytes, { type: "array" });
  return new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }));
}

/** Texto de apoio do Canvas (abas em CSV). Usado para copiar e para as ações do Canvas. */
export function contentFromWorkbookBytes(bytes, name = "") {
  if (/\.(csv|tsv)$/i.test(name)) return new TextDecoder().decode(bytes);
  return extractSpreadsheet(bytes);
}
