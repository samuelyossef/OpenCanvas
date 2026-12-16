// Guarda, só neste navegador, os bytes de uma planilha aberta no Canvas (IndexedDB).
// O localStorage não serve: um .xlsx de alguns MB estoura a cota dele.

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
    tx.onabort = () => reject(tx.error || new Error("transação abortada"));
  });
}

/** Grava (ou substitui) os bytes da planilha com este id. */
export function saveWorkbookBytes(id, bytes) {
  return runRequest("readwrite", (store) => store.put(bytes, id));
}

/** Lê os bytes da planilha. Resolve com undefined quando não existe. */
export function getWorkbookBytes(id) {
  return runRequest("readonly", (store) => store.get(id));
}

/** Baixa os bytes como arquivo. Usado pelo botão de exportar. */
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
