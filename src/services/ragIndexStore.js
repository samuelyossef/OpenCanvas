// Keeps the chunks of attached documents in this browser (IndexedDB), so a later research run
// with the same files does not need the OCR pages in memory again. Failures are not fatal:
// the caller falls back to building the index from the OCR pages.
import { buildDocumentIndex, documentSetKey, indexFromChunks } from "../lib/ragDocuments.js";
import { getOcrPages } from "./ocr/ocrAttachments.js";

const DB_NAME = "espaco-branco-rag";
const STORE_NAME = "chunks";
// The original PDFs of attached documents, for the page viewer. Stored with their chat's document key.
const PDF_STORE = "pdfs";
/** Larger PDFs are not kept: the viewer then asks for the file again. */
export const MAX_STORED_PDF_BYTES = 25 * 1024 * 1024;

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        if (!db.objectStoreNames.contains(PDF_STORE)) db.createObjectStore(PDF_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
    });
  }
  return dbPromise;
}

async function runRequest(mode, buildRequest, storeName = STORE_NAME) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = buildRequest(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

export function saveChunks(key, chunks) {
  return runRequest("readwrite", (store) => store.put(chunks, key));
}

export function loadChunks(key) {
  return runRequest("readonly", (store) => store.get(key));
}

/**
 * Index saved earlier under `key` (see documentSetKey). Used to resume a research run, whose
 * attachments are no longer in the chat's send. Null when nothing is stored.
 */
export async function loadDocumentIndexByKey(key) {
  if (!key) return null;
  try {
    return indexFromChunks(await loadChunks(key));
  } catch {
    return null;
  }
}

/**
 * Document index for the attached files: from IndexedDB when stored, otherwise from their OCR pages
 * (then stored for next time). Returns null when there is no text to search.
 */
export async function loadOrBuildDocumentIndex(files) {
  if (!files?.length) return null;
  const key = documentSetKey(files);
  try {
    const cached = indexFromChunks(await loadChunks(key));
    if (cached) return cached;
  } catch {
    // No IndexedDB here (private mode, old browser): build from memory below.
  }
  const built = await buildDocumentIndex(files.flatMap((f) => getOcrPages(f) || []));
  if (built) {
    try {
      await saveChunks(key, built.chunks);
    } catch {
      // Not stored: the index still works for this send.
    }
  }
  return built;
}

/**
 * Keeps the original PDFs of an attachment set in this browser, under its document key.
 * Files over MAX_STORED_PDF_BYTES are left out. Returns the names that were not kept.
 */
export async function savePdfFiles(key, files) {
  const kept = files.filter((f) => f.size <= MAX_STORED_PDF_BYTES);
  const skipped = files.filter((f) => f.size > MAX_STORED_PDF_BYTES).map((f) => f.name);
  if (kept.length) await runRequest("readwrite", (store) => store.put(kept, key), PDF_STORE);
  return { skipped };
}

/** The original PDFs stored under the key. Empty when there are none. */
export async function loadPdfFiles(key) {
  if (!key) return [];
  try {
    return (await runRequest("readonly", (store) => store.get(key), PDF_STORE)) || [];
  } catch {
    return [];
  }
}

/** Where the lines read by the OCR are kept for a document key. */
export const ocrLinesKey = (key) => `${key}#ocr`;

/** Removes everything stored for a document key: its chunks, its Canvas text, its OCR lines and its PDFs. */
export async function deleteStoredDocument(key) {
  if (!key) return;
  await Promise.all([
    runRequest("readwrite", (store) => store.delete(key)),
    runRequest("readwrite", (store) => store.delete(`${key}#canvas`)),
    runRequest("readwrite", (store) => store.delete(ocrLinesKey(key))),
    runRequest("readwrite", (store) => store.delete(key), PDF_STORE),
  ]);
}
