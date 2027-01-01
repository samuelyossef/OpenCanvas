// Text of a document attached in the Canvas chat, page by page, for the Canvas itself.
// PDF pages with no text layer are read by the local OCR, when it is on. Everything runs in the browser.
import { extractFileText } from "../lib/fileExtraction.js";
import { getExtension } from "../lib/fileFormats.js";
import { fileToBase64 } from "../lib/utils.js";
import { buildPagedDocument, documentTitleFromName, limitDocumentText } from "../lib/canvasDocumentText.js";
import { getOcrEnabled } from "../config/ocrPrefs.js";
import { combineExtractedDocuments } from "../lib/canvasDocumentText.js";
import { documentCitationSources, dropUnreadPages, locateSources } from "../lib/citationView.js";
import { expandPageMarkers } from "../lib/pageMarkers.js";
import { destroyPdfDocument } from "../lib/pdfDocument.js";
import { buildDocumentIndex, documentSetKey } from "../lib/ragDocuments.js";
import { passagesWithRewrite } from "../lib/ragRewrite.js";
import { getOcrPages } from "./ocr/ocrAttachments.js";
import { deleteStoredDocument, loadChunks, loadDocumentIndexByKey, loadPdfFiles, ocrLinesKey, saveChunks, savePdfFiles } from "./ragIndexStore.js";

/**
 * @returns {Promise<{ title, content, ocrSources, ocrPages, pageCount }>}
 *   ocrPages are all the pages of the file ({ fileName, page }), read by the OCR or not: the ones an answer
 *   or a Canvas document may cite. The name comes from chats saved when only the OCR pages were listed.
 */
export async function extractDocumentForCanvas(file) {
  const title = documentTitleFromName(file.name);
  if (getExtension(file.name) === "pdf") return extractPdf(file, title);
  const { text } = await extractFileText(file);
  return { title, content: limitDocumentText(text), ocrSources: [], ocrPages: [{ fileName: file.name, page: 1 }], pageCount: null, pages: [{ number: 1, text }] };
}

async function extractPdf(file, title) {
  const { readPdfPages } = await import("../lib/pdfText.js");
  const { ocrAttachment } = await import("./ocr/ocrAttachments.js");
  const { numPages, texts, doc } = await readPdfPages(await fileToBase64(file));
  destroyPdfDocument(doc);

  // The OCR only reads the scanned pages; its result replaces the text layer of those pages.
  const ocr = getOcrEnabled() ? await ocrAttachment(file, "pdf") : null;
  const ocrResults = ocr && !ocr.error ? ocr.pages ?? [] : [];
  const byPage = new Map(ocrResults.map((p) => [p.source.page, p.lines.map((l) => l.text).join("\n")]));
  // A failed OCR must not look like a blank page: the person is told, and the pages say why.
  const ocrError = ocr?.error || "";
  if (ocrError) {
    const { reportOcrError } = await import("./ocr/ocrAttachments.js");
    await reportOcrError(file, ocrError);
  }

  const pages = texts.map((text, i) => ({
    number: i + 1,
    text: byPage.has(i + 1) ? byPage.get(i + 1) : ocrError && !String(text ?? "").trim() ? `OCR falhou: ${ocrError}` : text,
  }));
  return {
    title,
    content: buildPagedDocument(pages),
    ocrSources: ocr && !ocr.error ? ocr.sources ?? [] : [],
    ocrPages: pages.map((p) => ({ fileName: file.name, page: p.number })),
    pageCount: numPages,
    pages,
  };
}

const canvasKey = (documentKey) => `${documentKey}#canvas`;

// The original PDF files of this session, for the viewer. IndexedDB has them after a reload.
const attachedPdfs = new Map();

/**
 * Remembers the PDFs of an attachment set, here and in this browser (IndexedDB), so the pages
 * are still there after a reload. Returns the document key of the set.
 */
export function rememberAttachedFiles(files) {
  const documentKey = documentSetKey(files);
  const pdfs = files.filter((f) => getExtension(f.name) === "pdf");
  if (pdfs.length) {
    attachedPdfs.set(documentKey, pdfs);
    savePdfFiles(documentKey, pdfs).catch(() => {});
  }
  return documentKey;
}

/** True when the attachment set has at least one PDF (its pages can be shown). */
export function hasPdfFiles(files = []) {
  return files.some((f) => getExtension(f.name) === "pdf");
}

/** The original PDF files of an attachment set: from this session, or from this browser after a reload. */
export async function loadAttachedPdfFiles(documentKey) {
  if (!documentKey) return [];
  if (attachedPdfs.has(documentKey)) return attachedPdfs.get(documentKey);
  const stored = await loadPdfFiles(documentKey);
  if (stored.length) attachedPdfs.set(documentKey, stored);
  return stored;
}

/**
 * Keeps where the OCR read each line of the scanned pages, so the viewer can highlight a cited passage
 * on a page with no text of its own. Call it after the text of the files was read.
 */
export async function rememberOcrLines(documentKey, files) {
  const pages = files.flatMap((file) => getOcrPages(file)).filter(({ source, lines }) => source.page && lines.some((l) => l.rect));
  if (!pages.length) return;
  const kept = pages.map(({ source, lines }) => ({
    fileName: source.fileName,
    page: source.page,
    runs: lines.filter((l) => l.rect).map(({ text, rect }) => ({ text, rect })),
  }));
  await saveChunks(ocrLinesKey(documentKey), kept).catch(() => {});
}

/** The lines the OCR read on one page: [{ text, rect }] in PDF points, or null when there are none. */
export async function loadOcrLines(documentKey, fileName, page) {
  try {
    const pages = (await loadChunks(ocrLinesKey(documentKey))) || [];
    return pages.find((p) => p.fileName === fileName && p.page === page)?.runs ?? null;
  } catch {
    return null;
  }
}

/** Forgets the PDFs and the stored text of a document, when its chat is gone. */
export async function forgetAttachedDocument(documentKey) {
  attachedPdfs.delete(documentKey);
  await deleteStoredDocument(documentKey);
}

/**
 * Documents attached in the normal chat: the text (text layer and OCR) is indexed for follow-up
 * questions, and the paged Canvas version is kept for the "open in Canvas" button.
 * Stored in this browser under the document set key, so a later message finds them.
 * @returns {Promise<{ documentKey: string, combined: object }>}
 */
export async function prepareAttachedDocument(files) {
  rememberAttachedFiles(files);
  const extractions = [];
  for (const file of files) extractions.push({ file, ...(await extractDocumentForCanvas(file)) });
  const combined = combineExtractedDocuments(extractions);
  const documentKey = documentSetKey(files);
  await rememberOcrLines(documentKey, files);
  const pages = extractions.flatMap(({ file, pages: filePages }) =>
    filePages.map((p) => ({
      source: { fileName: file.name, page: p.number },
      origin: "text",
      lines: p.text.split("\n").map((text) => ({ text })),
    }))
  );
  const built = await buildDocumentIndex(pages);
  try {
    if (built) await saveChunks(documentKey, built.chunks);
    await saveChunks(canvasKey(documentKey), { title: combined.title, content: combined.content, ocrSources: combined.ocrSources, ocrPages: combined.ocrPages });
  } catch {
    // Not stored: the answer still uses the files of this send.
  }
  return { documentKey, combined, pdfPages: hasPdfFiles(files) };
}

/**
 * TXT and Markdown attachments of the normal chat: their text goes into the search index for follow-up
 * questions. No Canvas version is kept, and the file does not open in the Canvas.
 * Returns the document key, or null when no text could be read.
 */
export async function indexTextAttachments(files) {
  const pages = [];
  for (const file of files) {
    try {
      const { text } = await extractFileText(file);
      pages.push({ source: { fileName: file.name }, origin: "text", lines: text.split("\n").map((line) => ({ text: line })) });
    } catch {
      // A file with no readable text is left out; the send goes on with the others.
    }
  }
  const built = await buildDocumentIndex(pages);
  if (!built) return null;
  const key = documentSetKey(files);
  try {
    await saveChunks(key, built.chunks);
  } catch {
    // Not stored: the answer still uses the file of this send.
  }
  return key;
}

/** The paged Canvas version stored by prepareAttachedDocument. Null when there is none. */
export async function loadAttachedCanvasDocument(documentKey) {
  if (!documentKey) return null;
  try {
    return (await loadChunks(canvasKey(documentKey))) || null;
  } catch {
    return null;
  }
}

/**
 * Passages of the earlier attached documents of a conversation (keys, most recent first) for a follow-up
 * question, for the prompt: whole documents when they are short, otherwise the best chunks of each in full
 * (see passagesAcross). `rank` may reorder the chunks of long documents and `rewrite` may offer search words
 * (see passagesWithRewrite).
 * "" when none.
 */
export async function findDocumentPassages(documentKeys, question, { rewrite = null, rank = null, recentQuestions = [] } = {}) {
  const keys = (Array.isArray(documentKeys) ? documentKeys : [documentKeys]).filter(Boolean);
  const indexes = await Promise.all(keys.map((key) => loadDocumentIndexByKey(key).catch(() => null)));
  return (await passagesWithRewrite({ indexes, question, recentQuestions, rewrite, rank }))
    .map(({ fileName, where, text }) => `["${fileName}", ${where}]\n${text}`)
    .join("\n\n");
}

/**
 * Sources for the document citations of an answer: the pages that were read, with the passage that backs
 * each claim. `files` are the attachments of this send; `documentKeys` are the stored document they became
 * and the earlier ones a follow-up question searched. `sources` are the web or research sources of the answer.
 * Returns { text, sources, passages }: the text comes back without citations of pages the document does not have,
 * and passages are the document pages that were read.
 */
export async function documentSourcesFor({ text, files = [], documentKeys = [], sources: given = [] }) {
  const stored = await Promise.all(
    [...new Set(documentKeys.filter(Boolean))].map(async (key) => ({
      key,
      chunks: (await loadDocumentIndexByKey(key).catch(() => null))?.chunks ?? [],
    }))
  );
  const passages = stored.flatMap(({ chunks }) =>
    chunks.map((c) => ({ fileName: c.fileName, page: c.page ?? null, text: c.text, lineStart: c.lineStart, lineNumbers: c.lineNumbers }))
  );
  // Images are not in the stored index: their text comes from the OCR of this send.
  for (const file of files) {
    for (const { source, lines } of getOcrPages(file) || []) {
      if (passages.some((p) => p.fileName === source.fileName)) continue;
      passages.push({ fileName: source.fileName, page: source.page ?? null, text: lines.map((l) => l.text).join("\n") });
    }
  }
  // A page-only mark ("[p. 16]") names the only document, or the only one that has that page and line.
  const names = [...new Set(passages.map((p) => p.fileName))];
  const fileFor = ({ page, line }) => {
    if (names.length === 1) return names[0];
    const holds = passages.filter((p) => p.page === page && (!line || p.lineNumbers?.includes(line)));
    const found = [...new Set(holds.map((p) => p.fileName))];
    return found.length === 1 ? found[0] : null;
  };
  const checked = dropUnreadPages(expandPageMarkers(text, fileFor), passages);
  const firstIndex = Math.max(0, ...given.map((s, i) => s.index ?? i + 1)) + 1;
  const sources = documentCitationSources(checked, { passages, firstIndex });
  return {
    text: checked,
    passages,
    // Each source gets the stored document it comes from, the most recent first.
    sources: stored.reduce(
      (list, { key, chunks }) => locateSources(list, { documentKey: key, files: chunks.map((c) => c.fileName) }),
      [...given, ...sources]
    ),
  };
}
