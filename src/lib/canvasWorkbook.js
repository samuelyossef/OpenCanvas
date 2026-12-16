// Planilhas enviadas como anexo abrem no Canvas com o arquivo original (abas, mesclagens, formatos).
// Sem dependências: usado pela interface e pelos testes.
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
