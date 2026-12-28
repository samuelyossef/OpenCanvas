// Documents attached in the Canvas chat (PDF, Word, PowerPoint): the text becomes the Canvas document,
// page by page. Pure helpers, covered by the Node test suite.
import { getExtension } from "./fileFormats.js";

const CANVAS_DOCUMENT_EXTENSIONS = ["pdf", "docx", "doc", "pptx"];

/** True for the files whose text goes straight to the Canvas. Spreadsheets are handled as workbooks. */
export function isCanvasDocumentFile(file) {
  return CANVAS_DOCUMENT_EXTENSIONS.includes(getExtension(file?.name));
}

/** The file name without its extension, as the Canvas title. */
export function documentTitleFromName(name = "") {
  return String(name).replace(/\.[^.]+$/, "").trim() || "Documento";
}

/** pages: [{ number, text }]. Each page is a section, so the pagination of the file stays visible. */
export function buildPagedDocument(pages = []) {
  return pages
    .map(({ number, text }) => {
      const body = String(text ?? "").trim() || "(sem texto nesta página)";
      return `## Página ${number}\n\n${body}`;
    })
    .join("\n\n");
}

/**
 * Joins the extractions of several files into one Canvas document.
 * extractions: [{ title, content, ocrSources, ocrPages }]. With more than one file, each gets a heading.
 */
export function combineExtractedDocuments(extractions = []) {
  const single = extractions.length === 1;
  return {
    title: single ? extractions[0].title : extractions.map((e) => e.title).join(" + "),
    content: single
      ? extractions[0].content
      : extractions.map((e) => `# ${e.title}\n\n${e.content}`).join("\n\n"),
    ocrSources: extractions.flatMap((e) => e.ocrSources || []),
    ocrPages: extractions.flatMap((e) => e.ocrPages || []),
    names: extractions.map((e) => e.title).join(", "),
  };
}
