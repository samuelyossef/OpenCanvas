// Documents attached in the Canvas chat (PDF, Word, PowerPoint): the text becomes the Canvas document,
// page by page. Pure helpers, covered by the Node test suite.
import { getExtension } from "./fileFormats.js";

const CANVAS_DOCUMENT_EXTENSIONS = ["pdf", "docx", "doc", "pptx"];

/**
 * Largest text the Canvas keeps. The chat is saved in localStorage, which has a small quota, so a
 * longer extraction would be dropped silently after a reload. The full text still goes to the search index.
 */
export const MAX_CANVAS_DOCUMENT_CHARS = 150000;

/** Cuts the text at the limit and says so, so the person knows part of the file is not in the Canvas. */
export function limitDocumentText(text = "") {
  if (text.length <= MAX_CANVAS_DOCUMENT_CHARS) return text;
  return `${text.slice(0, MAX_CANVAS_DOCUMENT_CHARS)}\n\n[Texto cortado: o documento passa do limite de ${MAX_CANVAS_DOCUMENT_CHARS} caracteres do Canvas. O restante fica de fora do Canvas.]`;
}

/** True for the files whose text goes straight to the Canvas. Spreadsheets are handled as workbooks. */
export function isCanvasDocumentFile(file) {
  return CANVAS_DOCUMENT_EXTENSIONS.includes(getExtension(file?.name));
}

/**
 * TXT and Markdown attachments: their text is indexed for follow-up questions in the normal chat, but they
 * do not open in the Canvas (the Canvas takes only the document formats above).
 */
const TEXT_INDEX_EXTENSIONS = ["txt", "md", "markdown"];

export function isIndexableTextFile(file) {
  return TEXT_INDEX_EXTENSIONS.includes(getExtension(file?.name));
}

/** The file name without its extension, as the Canvas title. */
export function documentTitleFromName(name = "") {
  return String(name).replace(/\.[^.]+$/, "").trim() || "Documento";
}

/** What the model is asked when a file comes with no question: a short summary, the rest is in the Canvas. */
export const DOCUMENT_SUMMARY_REQUEST =
  "Resuma o documento anexado em até cinco linhas, em texto corrido, sem tabelas nem gráficos. Ao final, diga que o texto completo, com as tabelas, pode ser aberto no Canvas pelo botão \"Abrir no Canvas\".";

/** Added to a question about attached files, so the first answer already has its references. */
export const DOCUMENT_CITATION_RULE =
  'Se a resposta usar o conteúdo dos arquivos anexados, cite a fonte logo após cada frase que o usa, no formato [Fonte: "nome do arquivo", página N]. Use o nome exato de cada arquivo. Se não souber a página, use [Fonte: "nome do arquivo"]. Não invente fontes. Não cite dentro de um texto que a pessoa vai usar em outro lugar.';

/**
 * Text of a PDF for a model that does not take files, up to `maxChars`. Each page says its number, so it
 * can be cited. Pages with no text are left out (the OCR reads them).
 * Returns { text, unsentPages }: "" when no page has text, and the numbers of the pages past the limit.
 */
export function joinPdfPages(texts = [], maxChars = Infinity) {
  let text = "";
  const unsentPages = [];
  texts.forEach((raw, i) => {
    const page = String(raw ?? "").replace(/[ \t]+/g, " ").trim();
    if (!page) return;
    const head = `${text ? "\n\n" : ""}[Página ${i + 1}]\n`;
    if (text.length + head.length >= maxChars) unsentPages.push(i + 1);
    else text += head + page;
  });
  return { text: text.length > maxChars ? `${text.slice(0, maxChars)}\n[texto truncado]` : text, unsentPages };
}

/** pages: [{ number, text }]. Each page is a section, so the pagination of the file stays visible. */
export function buildPagedDocument(pages = []) {
  return limitDocumentText(
    pages
      .map(({ number, text }) => {
        const body = String(text ?? "").trim() || "(sem texto nesta página)";
        return `## Página ${number}\n\n${body}`;
      })
      .join("\n\n")
  );
}

/**
 * Joins the extractions of several files into one Canvas document.
 * extractions: [{ title, content, ocrSources, ocrPages }]. With more than one file, each gets a heading.
 */
export function combineExtractedDocuments(extractions = []) {
  const single = extractions.length === 1;
  return {
    title: single ? extractions[0].title : extractions.map((e) => e.title).join(" + "),
    content: limitDocumentText(
      single ? extractions[0].content : extractions.map((e) => `# ${e.title}\n\n${e.content}`).join("\n\n")
    ),
    ocrSources: extractions.flatMap((e) => e.ocrSources || []),
    ocrPages: extractions.flatMap((e) => e.ocrPages || []),
    names: extractions.map((e) => e.title).join(", "),
  };
}
