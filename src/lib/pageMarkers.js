// Page-only citations of an answer, "[p. 16]" or "[p. 16; p. 17]", written as the model writes them
// when the prompt names no file. Pure: no browser APIs.

// [p. 16], [p16; p. 17], [página 3, p. 4], [page 5]. The brackets are not a link.
const PAGE_MARK = /\[((?:p{1,2}\.?|p[áa]g(?:ina)?\.?|page)\s*\d+(?:\s*[;,]\s*(?:p{1,2}\.?\s*|p[áa]g(?:ina)?\.?\s*|page\s*)?\d+)*)\](?!\()/giu;

/**
 * Turns each page of a page-only marker into a marker that names the file: "[p. 16; p. 17]" becomes
 * `["a.pdf", página 16] ["a.pdf", página 17]`. Only when the answer has a single document `fileName`;
 * with none or several, the text is returned as it is.
 */
export function expandPageMarkers(text, fileName) {
  const raw = String(text ?? "");
  if (!fileName) return raw;
  return raw.replace(PAGE_MARK, (_, inner) =>
    [...inner.matchAll(/\d+/g)].map((n) => `["${fileName}", página ${n[0]}]`).join(" ")
  );
}
