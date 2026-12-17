import { t } from "../i18n/index.js";
// Stores, only in this browser, the bytes of a spreadsheet opened in the Canvas (IndexedDB).
// localStorage is not suitable: a .xlsx of a few MB exceeds its quota.

const DB_NAME = "espaco-branco-workbooks";
const STORE_NAME = "workbooks";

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
    tx.onabort = () => reject(tx.error || new Error(t("workbook.txAborted")));
  });
}

/** Writes (or replaces) the spreadsheet bytes with this id. */
export function saveWorkbookBytes(id, bytes) {
  return runRequest("readwrite", (store) => store.put(bytes, id));
}

/** Reads the spreadsheet bytes. Resolves with undefined when it does not exist. */
export function getWorkbookBytes(id) {
  return runRequest("readonly", (store) => store.get(id));
}

/** Downloads the bytes as a file. Used by the export button. */
export function downloadWorkbookBytes(bytes, fileName, mimeType) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
