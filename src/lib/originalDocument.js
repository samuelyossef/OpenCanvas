// Which stored PDF the original panel shows for a cited file name. Pure: no browser APIs.

const looseName = (name) =>
  String(name ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\.pdf$/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * The stored file a citation means. `fileName` null means the first file. The name the model wrote may differ
 * a little from the file (case, accents, no extension); when the document has a single PDF, that is the one it
 * means. Null when nothing matches.
 */
export function pickOriginalFile(files = [], fileName = null) {
  if (!files.length) return null;
  if (!fileName) return files[0];
  const exact = files.find((f) => f.name === fileName);
  if (exact) return exact;
  const loose = files.find((f) => looseName(f.name) === looseName(fileName));
  if (loose) return loose;
  return files.length === 1 ? files[0] : null;
}
