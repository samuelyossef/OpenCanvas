// Text of a PDF, read in the browser with pdf.js. Loaded only when a PDF has to be turned into text,
// so the worker setup (a Vite asset) never runs in the Node test suite.
const MAX_PDF_CHARS = 60000;

export async function extractPdfText(base64) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const doc = await pdfjs.getDocument({ data: bytes }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str).join(" "));
  }
  const text = pages.join("\n\n").replace(/[ \t]+/g, " ").trim();
  return text.length > MAX_PDF_CHARS ? `${text.slice(0, MAX_PDF_CHARS)}\n[texto truncado]` : text;
}
