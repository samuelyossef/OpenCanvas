// Text of a document attached in the Canvas chat, page by page, for the Canvas itself.
// PDF pages with no text layer are read by the local OCR, when it is on. Everything runs in the browser.
import { extractFileText } from "../lib/fileExtraction.js";
import { getExtension } from "../lib/fileFormats.js";
import { fileToBase64 } from "../lib/utils.js";
import { buildPagedDocument, documentTitleFromName } from "../lib/canvasDocumentText.js";
import { getOcrEnabled } from "../config/ocrPrefs.js";

/**
 * @returns {Promise<{ title, content, ocrSources, ocrPages, pageCount }>}
 *   ocrPages are the sources ({ fileName, page }) that the OCR read, as the Canvas keeps them for citations.
 */
export async function extractDocumentForCanvas(file) {
  const title = documentTitleFromName(file.name);
  if (getExtension(file.name) === "pdf") return extractPdf(file, title);
  const { text } = await extractFileText(file);
  return { title, content: text, ocrSources: [], ocrPages: [], pageCount: null };
}

async function extractPdf(file, title) {
  const { readPdfPages } = await import("../lib/pdfText.js");
  const { ocrAttachment } = await import("./ocr/ocrAttachments.js");
  const { numPages, texts, doc } = await readPdfPages(await fileToBase64(file));
  doc.destroy();

  // The OCR only reads the scanned pages; its result replaces the text layer of those pages.
  const ocr = getOcrEnabled() ? await ocrAttachment(file, "pdf") : null;
  const ocrResults = ocr && !ocr.error ? ocr.pages ?? [] : [];
  const byPage = new Map(ocrResults.map((p) => [p.source.page, p.lines.map((l) => l.text).join("\n")]));

  const pages = texts.map((text, i) => ({
    number: i + 1,
    text: byPage.has(i + 1) ? byPage.get(i + 1) : text,
  }));
  return {
    title,
    content: buildPagedDocument(pages),
    ocrSources: ocr && !ocr.error ? ocr.sources ?? [] : [],
    ocrPages: ocrResults.map((p) => p.source),
    pageCount: numPages,
  };
}
