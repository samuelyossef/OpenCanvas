// Runs the local OCR on attachments and returns the text block with its sources.
// Images are always read. PDFs are read only on pages without a text layer (scanned pages).
// Results are cached per File, so the OCR starts when the file is attached and the send reuses it.
// Never throws: a failure comes back as { error }, so the send goes on without the OCR text.
import { fileToBase64 } from "../../lib/utils.js";
import { destroyPdfDocument } from "../../lib/pdfDocument.js";
import { OCR_MAX_PAGES, buildOcrBlock, ocrSourceList, pageNeedsOcr } from "../../lib/ocrText.js";
import { t } from "../../i18n/index.js";

/** Scanned pages are drawn at twice their size, so small text stays readable for the OCR. */
const PAGE_SCALE = 2;

const NONE = { block: "", sources: [] };

// File -> Promise of the result (in progress or done). Failures are removed, so a retry can work.
const pending = new WeakMap();
// File -> the finished result, for the chat message to read synchronously.
const finished = new WeakMap();

/**
 * For the Gemini path and for attaching: the attachment is a File from the composer.
 * @returns {Promise<{ block: string, sources: { label: string, confidence: number | null }[] } | { error: string }>}
 *   block is "" when there is no text to recognize (a PDF with a full text layer, for example).
 */
export function ocrAttachment(file, category) {
  if (!pending.has(file)) {
    const run = (async () => {
      if (category === "image") return await announce(await ocrImage(file, file.name));
      if (category === "pdf") return await announce(await ocrPdf(await fileToBase64(file), file.name));
      return NONE;
    })()
      .catch((err) => ({ error: err?.message || "erro desconhecido" }))
      .then((result) => {
        if (result.error) pending.delete(file);
        else finished.set(file, result);
        return result;
      });
    pending.set(file, run);
  }
  return pending.get(file);
}

/** Starts the OCR of a newly attached file in the background, and tells the person of a failure. */
export function prefetchOcr(file, category) {
  ocrAttachment(file, category).then((result) => {
    if (result.error) reportOcrError(file, result.error);
  });
}

/** Sources of a finished OCR, for the chat message. Undefined while the OCR is running or when there is none. */
export function getOcrSources(file) {
  const result = finished.get(file);
  return result?.sources?.length ? result.sources : undefined;
}

/**
 * Recognized lines per page of a finished OCR, for the document index of Deep Research.
 * [{ source: { fileName, page? }, origin: "ocr", lines: [{ text, score, rect }] }], or [] when there is none.
 */
export function getOcrPages(file) {
  return finished.get(file)?.pages ?? [];
}

/**
 * For the OpenRouter path: the attachment is already a base64 inline part, as the chat payload has it.
 * Not cached per File (the payload has no File object); same contract as ocrAttachment.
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
  const results = [{ source: { fileName }, origin: "ocr", lines }];
  return { block: buildOcrBlock(results), sources: ocrSourceList(results), pages: results };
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
      const blob = await renderPdfPage(doc, number, PAGE_SCALE);
      // The image is the page drawn at PAGE_SCALE: dividing gives PDF points.
      const lines = (await recognizeImage(blob)).map((line) => ({ ...line, rect: scaleRect(line.rect, 1 / PAGE_SCALE) }));
      results.push({ source: { fileName, page: number }, origin: "ocr", lines });
    }
    return { block: buildOcrBlock(results), sources: ocrSourceList(results), pages: results };
  } finally {
    destroyPdfDocument(doc);
  }
}

function scaleRect(rect, by) {
  return rect && { x: rect.x * by, y: rect.y * by, width: rect.width * by, height: rect.height * by };
}

/** Shows the sources that the OCR read, so the person sees where the text came from. */
async function announce(result) {
  if (result.sources?.length) {
    // Dynamic: the toast store is a React-side module, kept out of the test suite's imports.
    const { toastStore } = await import("../../lib/notifications.jsx");
    const list = result.sources.map((s) => s.label).join(", ");
    toastStore.add({ text: t("ocr.sources", { list }), tone: "info", duration: 6000 });
  }
  return result;
}

/** Shows the person that the OCR of a file failed (the text of its scanned pages is missing). */
export async function reportOcrError(file, message) {
  const { toastStore } = await import("../../lib/notifications.jsx");
  toastStore.add({ text: t("ocr.failed", { name: file.name, error: message }), tone: "error", duration: 7000 });
}

function base64ToBlob(data, mimeType) {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: mimeType });
}
