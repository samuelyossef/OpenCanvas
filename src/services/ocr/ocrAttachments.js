// Runs the local OCR on one attachment and returns the text block with its sources.
// Images are always read. PDFs are read only on pages without a text layer (scanned pages).
// Never throws: a failure comes back as { error }, so the send goes on without the OCR text.
import { fileToBase64 } from "../../lib/utils.js";
import { OCR_MAX_PAGES, buildOcrBlock, ocrSourcesSummary, pageNeedsOcr } from "../../lib/ocrText.js";

/**
 * @returns {Promise<{ block: string, sources: string[], pagesSkipped?: number } | { error: string }>}
 *   block is "" when the attachment has no text to recognize (a PDF with a full text layer, for example).
 */
export async function ocrAttachment(file, category) {
  try {
    // Loaded here, not at the top: the OCR and the PDF reader stay out of the first load of the app.
    const { recognizeImage } = await import("./paddleOcr.js");
    if (category === "image") {
      const lines = await recognizeImage(file);
      const results = [{ source: { fileName: file.name }, lines }];
      return { block: buildOcrBlock(results), sources: ocrSourcesSummary(results) };
    }
    if (category === "pdf") return await ocrPdf(file, recognizeImage);
    return { block: "", sources: [] };
  } catch (err) {
    return { error: err?.message || "erro desconhecido" };
  }
}

async function ocrPdf(file, recognizeImage) {
  const { readPdfPages, renderPdfPage } = await import("../../lib/pdfText.js");
  const { texts, doc } = await readPdfPages(await fileToBase64(file));
  try {
    const scanned = texts.map((text, i) => ({ number: i + 1, text })).filter((p) => pageNeedsOcr(p.text));
    const pages = scanned.slice(0, OCR_MAX_PAGES);
    const results = [];
    for (const { number } of pages) {
      const blob = await renderPdfPage(doc, number);
      const lines = await recognizeImage(blob);
      results.push({ source: { fileName: file.name, page: number }, lines });
    }
    const skipped = scanned.length - pages.length;
    return {
      block: buildOcrBlock(results),
      sources: ocrSourcesSummary(results),
      pagesSkipped: skipped > 0 ? skipped : 0,
    };
  } finally {
    doc.destroy();
  }
}
