// Page-only citations of an answer, "[p. 16]", "[p. 11, linha 8]" or "(p. 3; p. 4)", written as the model writes
// them when it leaves the file name out. Pure: no browser APIs.

const WORD = String.raw`(?:pp?\.?|p[áa]gs?\.?|p[áa]ginas?|pages?)`;
const LINE = String.raw`(?:linhas?|lines?|l[íi]neas?|lin\.|l\.)\s*\d+(?:\s*(?:[-–—]|a|to|e|and|y|,)\s*\d+(?!\d))*`;
const PART = String.raw`(?:tabelas?|tables?|tablas?|trechos?|passagem|passage)(?:\s*\d+)?`;
const ENTRY = String.raw`\d+(?:\s*[-–—]\s*\d+)?(?:\s*[,:]?\s*(?:${LINE}|${PART}))?`;
const LIST = String.raw`\s*${ENTRY}(?:\s*(?:[;,]|e|and|y|&)\s*(?:${WORD}\s*)?${ENTRY})*`;
const LEAD = String.raw`(?:(?:fontes?|sources?|fuentes?|documento|document|trechos?)\s*[:,]\s*)?`;
// Square brackets take any page word. Parentheses are common in prose, so they need "p." or the whole word.
const STRICT = String.raw`(?:pp?\.|p[áa]gs?\.|p[áa]ginas?|pages?)`;
const PAGE_MARK = new RegExp(
  String.raw`(?:\[|【)${LEAD}(${WORD}${LIST})\s*(?:\]|】)(?!\()|\(${LEAD}(${STRICT}${LIST})\s*\)`,
  "giu"
);
const EACH = new RegExp(
  String.raw`(\d+)(?:\s*[-–—]\s*(\d+))?(?:\s*[,:]?\s*(?:(${LINE})|${PART}))?`,
  "giu"
);
/** A page range longer than this keeps only its two ends. */
const MAX_RANGE = 5;

function places(inner) {
  return [...inner.matchAll(EACH)].flatMap(([, from, to, lines]) => {
    const first = Number(from);
    const last = Number(to ?? from);
    const line = lines ? Number(lines.match(/\d+/)[0]) : null;
    if (last <= first) return [{ page: first, line }];
    const pages = last - first < MAX_RANGE ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : [first, last];
    return pages.map((page) => ({ page, line: null }));
  });
}

/**
 * Turns each page of a page-only marker into a marker that names the file: "[p. 16; p. 17]" becomes
 * `["a.pdf", página 16] ["a.pdf", página 17]`, keeping the line when there is one. `fileFor` is the only
 * document of the answer, or a function of { page, line } that says which document it is. A marker with a
 * place of no known document stays as it is.
 */
export function expandPageMarkers(text, fileFor) {
  const raw = String(text ?? "");
  if (!fileFor) return raw;
  const nameOf = typeof fileFor === "function" ? fileFor : () => fileFor;
  return raw.replace(PAGE_MARK, (mark, square, round) => {
    const out = places(square ?? round).map((place) => {
      const name = nameOf(place);
      return name ? `["${name}", página ${place.page}${place.line ? `, linha ${place.line}` : ""}]` : null;
    });
    return out.every(Boolean) ? out.join(" ") : mark;
  });
}
