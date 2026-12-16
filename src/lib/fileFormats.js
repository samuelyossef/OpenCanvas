// Formatos aceitos como anexo no compositor. Sem dependências: usado pela interface e pelos testes.

/** Limite por arquivo anexado. Acima disso o anexo é recusado com mensagem clara. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Limite de texto extraído enviado ao modelo por arquivo (evita estourar o contexto). */
export const MAX_EXTRACTED_CHARS = 24000;

/** Formatos de texto e código: lidos como UTF-8 e enviados como texto. */
export const TEXT_EXTENSIONS = [
  "c", "cpp", "cc", "h", "hpp", "cs", "css", "go", "html", "htm", "java", "js", "jsx",
  "json", "log", "markdown", "md", "php", "py", "rb", "sh", "sql", "tex", "ts", "tsx",
  "txt", "xml", "yaml", "yml", "csv", "tsv",
];

/** Formatos de Office e OpenDocument: o texto é extraído no navegador antes de ir ao modelo. */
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

/** Lista de extensões para o atributo accept do input de arquivo. */
export const ACCEPT_ATTRIBUTE = [
  ...TEXT_EXTENSIONS,
  ...Object.keys(OFFICE_FORMATS),
  ...PDF_EXTENSIONS,
]
  .map((ext) => `.${ext}`)
  .concat(["image/*", "audio/*"])
  .join(",");

/** Legenda humana dos formatos aceitos, usada na mensagem de erro. */
export const SUPPORTED_FORMATS_TEXT =
  "texto e código (.txt, .md, .csv, .tsv, .json, .html, .py, .js, .ts, .java, .c, .cpp, .cs, .go, .php, .rb, .sh, .tex, .css, entre outros), planilhas (.xlsx, .ods), documentos (.docx, .doc, .pdf), apresentações (.pptx), imagens e áudio";

/** Diz se o arquivo pode ser anexado. Olha a extensão primeiro e o MIME como reserva. */
export function isSupportedFile(file) {
  const ext = getExtension(file?.name);
  const type = String(file?.type || "").toLowerCase();
  if (TEXT_EXTENSIONS.includes(ext) || ext in OFFICE_FORMATS || PDF_EXTENSIONS.includes(ext)) return true;
  if (type.startsWith("image/") || type.startsWith("audio/") || type.startsWith("text/")) return true;
  return type === "application/pdf" || type === "application/json";
}

/**
 * Valida um anexo antes de ele entrar no compositor.
 * Devolve a mensagem de erro para o usuário, ou null quando o arquivo está aceito.
 */
export function getAttachmentProblem(file) {
  const name = file?.name || "arquivo";
  if (!isSupportedFile(file)) {
    const ext = getExtension(name);
    return `Formato não suportado${ext ? ` (.${ext})` : ""}: "${name}". Aceitos: ${SUPPORTED_FORMATS_TEXT}.`;
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `"${name}" tem ${formatMegabytes(file.size)}; o limite por arquivo é ${formatMegabytes(MAX_ATTACHMENT_BYTES)}.`;
  }
  return null;
}

function formatMegabytes(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
