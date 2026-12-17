// Runs the local OCR on attachments and returns the text block with its sources.
// Images are always read. PDFs are read only on pages without a text layer (scanned pages).
// Never throws: a failure comes back as { error }, so the send goes on without the OCR text.
import { fileToBase64 } from "../../lib/utils.js";
import { OCR_MAX_PAGES, buildOcrBlock, ocrSourcesSummary, pageNeedsOcr } from "../../lib/ocrText.js";
import { t } from "../../i18n/index.js";

const NONE = { block: "", sources: [] };

/**
 * For the Gemini path: the attachment is a File from the composer.
 * @returns {Promise<{ block: string, sources: string[] } | { error: string }>}
 *   block is "" when there is no text to recognize (a PDF with a full text layer, for example).
 */
export async function ocrAttachment(file, category) {
  try {
    if (category === "image") return await announce(await ocrImage(file, file.name));
    if (category === "pdf") return await announce(await ocrPdf(await fileToBase64(file), file.name));
    return NONE;
  } catch (err) {
    return { error: err?.message || "erro desconhecido" };
  }
}

/**
 * For the OpenRouter path: the attachment is already a base64 inline part, as the chat payload has it.
 * Same contract as ocrAttachment.
 */
export async function ocrInlinePart(inlineData, fileName) {
  try {
    const mime = String(inlineData?.mimeType || "").toLowerCase();
    if (mime === "application/pdf") return await announce(await ocrPdf(inlineData.data, fileName));
    if (mime.startsWith("image/")) return await announce(await ocrImage(base64ToBlob(inlineData.data, mime), fileName));
    return NONE;
  } catch (err) {
    return { error: err?.message || "erro desconhecido" };
  }
}

async function ocrImage(blob, fileName) {
  const { recognizeImage } = await import("./paddleOcr.js");
  const lines = await recognizeImage(blob);
  const results = [{ source: { fileName }, lines }];
  return { block: buildOcrBlock(results), sources: ocrSourcesSummary(results) };
}

async function ocrPdf(base64, fileName) {
  const [{ recognizeImage }, { readPdfPages, renderPdfPage }] = await Promise.all([
    import("./paddleOcr.js"),
    import("../../lib/pdfText.js"),
  ]);
  const { texts, doc } = await readPdfPages(base64);
  try {
    const scanned = texts.map((text, i) => ({ number: i + 1, text })).filter((p) => pageNeedsOcr(p.text));
    const pages = scanned.slice(0, OCR_MAX_PAGES);
    const results = [];
    for (const { number } of pages) {
      const blob = await renderPdfPage(doc, number);
      const lines = await recognizeImage(blob);
      results.push({ source: { fileName, page: number }, lines });
    }
    return { block: buildOcrBlock(results), sources: ocrSourcesSummary(results) };
  } finally {
    doc.destroy();
  }
}

/** Shows the sources that the OCR read, so the person sees where the text came from. */
async function announce(result) {
  if (result.sources?.length) {
    // Dynamic: the toast store is a React-side module, kept out of the test suite's imports.
    const { toastStore } = await import("../../lib/notifications.jsx");
    toastStore.add({ text: t("ocr.sources", { list: result.sources.join(", ") }), tone: "info", duration: 6000 });
  }
  return result;
}

function base64ToBlob(data, mimeType) {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: mimeType });
}
