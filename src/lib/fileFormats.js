import { t } from "../i18n/index.js";
// Formats accepted as attachments in the composer. No dependencies: used by the interface and the tests.

/** Limit per attached file. Above this, the attachment is rejected with a clear message. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Limit of extracted text sent to the model per file (avoids overflowing the context). */
export const MAX_EXTRACTED_CHARS = 24000;

/** Formatos de texto e código: lidos como UTF-8 e enviados como texto. */
export const TEXT_EXTENSIONS = [
  "c", "cpp", "cc", "h", "hpp", "cs", "css", "go", "html", "htm", "java", "js", "jsx",
  "json", "log", "markdown", "md", "php", "py", "rb", "sh", "sql", "tex", "ts", "tsx",
  "txt", "xml", "yaml", "yml", "csv", "tsv",
];

/** Office and OpenDocument formats: the text is extracted in the browser before it goes to the model. */
export const OFFICE_FORMATS = {
  xlsx: { label: "XLSX", kind: "spreadsheet", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  ods: { label: "ODS", kind: "spreadsheet", mimeType: "application/vnd.oasis.opendocument.spreadsheet" },
  docx: { label: "DOCX", kind: "word", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  doc: { label: "DOC", kind: "word-legacy", mimeType: "application/msword" },
  pptx: { label: "PPTX", kind: "slides", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
};

export const PDF_EXTENSIONS = ["pdf"];

export function getExtension(name = "") {
  const clean = String(name).toLowerCase();
  const dot = clean.lastIndexOf(".");
  return dot === -1 ? "" : clean.slice(dot + 1);
}

/** List of extensions for the file input's accept attribute. */
export const ACCEPT_ATTRIBUTE = [
  ...TEXT_EXTENSIONS,
  ...Object.keys(OFFICE_FORMATS),
  ...PDF_EXTENSIONS,
]
  .map((ext) => `.${ext}`)
  .concat(["image/*", "audio/*"])
  .join(",");

/** Human-readable list of accepted formats, used in the error message. */
export const SUPPORTED_FORMATS_TEXT =
  "texto e código (.txt, .md, .csv, .tsv, .json, .html, .py, .js, .ts, .java, .c, .cpp, .cs, .go, .php, .rb, .sh, .tex, .css, entre outros), planilhas (.xlsx, .ods), documentos (.docx, .doc, .pdf), apresentações (.pptx), imagens e áudio";

/** Says whether the file can be attached. Checks the extension first and the MIME type as a fallback. */
export function isSupportedFile(file) {
  const ext = getExtension(file?.name);
  const type = String(file?.type || "").toLowerCase();
  if (TEXT_EXTENSIONS.includes(ext) || ext in OFFICE_FORMATS || PDF_EXTENSIONS.includes(ext)) return true;
  if (type.startsWith("image/") || type.startsWith("audio/") || type.startsWith("text/")) return true;
  return type === "application/pdf" || type === "application/json";
}

/**
 * Validates an attachment before it enters the composer.
 * Returns the error message for the user, or null when the file is accepted.
 */
export function getAttachmentProblem(file) {
  const name = file?.name || "arquivo";
  if (!isSupportedFile(file)) {
    const ext = getExtension(name);
    return t("files.unsupported", { ext: ext ? ` (.${ext})` : "", name, formats: SUPPORTED_FORMATS_TEXT });
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return t("files.tooLarge", { name, size: formatMegabytes(file.size), limit: formatMegabytes(MAX_ATTACHMENT_BYTES) });
  }
  return null;
}

function formatMegabytes(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
