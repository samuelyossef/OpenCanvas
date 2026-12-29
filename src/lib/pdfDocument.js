// Releases a pdf.js document. pdf.js 6 has no destroy() on the document itself: the loading task
// owns the worker and transport, so that is what is destroyed. Older versions also accept this.
export function destroyPdfDocument(doc) {
  if (!doc) return Promise.resolve();
  const task = doc.loadingTask;
  if (task && typeof task.destroy === "function") return Promise.resolve(task.destroy()).catch(() => {});
  if (typeof doc.destroy === "function") return Promise.resolve(doc.destroy()).catch(() => {});
  return Promise.resolve();
}
