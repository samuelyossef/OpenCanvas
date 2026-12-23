// Keeps the chunks of attached documents in this browser (IndexedDB), so a later research run
// with the same files does not need the OCR pages in memory again. Failures are not fatal:
// the caller falls back to building the index from the OCR pages.
import { buildDocumentIndex, documentSetKey, indexFromChunks } from "../lib/ragDocuments.js";
import { getOcrPages } from "./ocr/ocrAttachments.js";

const DB_NAME = "espaco-branco-rag";
const STORE_NAME = "chunks";

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
    });
  }
  return dbPromise;
}

async function runRequest(mode, buildRequest) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const request = buildRequest(tx.objectStore(STORE_NAME));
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
