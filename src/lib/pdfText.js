// Text of a PDF, read in the browser with pdf.js. Loaded only when a PDF has to be turned into text,
// so the worker setup (a Vite asset) never runs in the Node test suite.
import { itemsToLines } from "./pdfLayout.js";
import { joinPdfPages } from "./canvasDocumentText.js";

const MAX_PDF_CHARS = 60000;

/** Loads pdf.js on first use and opens the document. */
async function loadDocument(base64) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  // Decoders for scanned pages (see vite.config.js). Absolute, because the worker resolves it.
  const wasmUrl = new URL(`${import.meta.env.BASE_URL}pdfjs/wasm/`, window.location.href).href;
  return pdfjs.getDocument({ data: bytes, wasmUrl }).promise;
}

/** Opens a PDF and returns its text per page, plus the document for rendering pages later. */
export async function readPdfPages(base64) {
  const doc = await loadDocument(base64);
  const texts = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    // Lines and table columns of the page, as they are laid out (not one long run of words).
    texts.push(itemsToLines(content.items));
  }
  return { numPages: doc.numPages, texts, doc };
}

/** Opens a PDF for rendering its pages, without reading the text. The caller destroys the document. */
export async function openPdfDocument(base64) {
  return loadDocument(base64);
}

/** Renders one PDF page to a PNG Blob, for the OCR. Scale 2 keeps small text readable. */
export async function renderPdfPage(doc, pageNumber, scale = 2) {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error("não consegui desenhar a página do PDF.");
  return blob;
}

/** Text of a PDF for the chat, with the pages that did not fit: { text, unsentPages }. */
export async function extractPdfText(base64) {
  const doc = await loadDocument(base64);
  const pages = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str).join(" "));
  }
  return joinPdfPages(pages, MAX_PDF_CHARS);
}
