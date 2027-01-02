// Source list and citation checks for Deep Research and document answers.
// Pure: no browser APIs.

/** Key prefix of a worker answer that came with no source. It may complement a report, never support one alone. */
export const NO_SOURCE_PREFIX = "sem-fonte:";

const CITATION = /\[(\d{1,3})\]/g;

/**
 * Builds one numbered source list from findings. Each finding is
 * { key, label, url?, fileName?, page?, confidence? }, where `key` identifies the source
 * (a URL or a chunk id). Duplicates keep their first number.
 * Returns { sources: [{ n, key, label, url, fileName, page, confidence }], numberOf: Map<key, n> }.
 */
export function buildSourceList(findings) {
  const sources = [];
  const numberOf = new Map();
  for (const finding of Array.isArray(findings) ? findings : []) {
    const key = String(finding?.key ?? "").trim();
    if (!key || numberOf.has(key)) continue;
    const n = sources.length + 1;
    numberOf.set(key, n);
    sources.push({
      n,
      key,
      label: String(finding.label ?? key),
      url: finding.url ?? null,
      fileName: finding.fileName ?? null,
      page: finding.page ?? null,
      confidence: Number.isFinite(finding.confidence) ? finding.confidence : null,
      excerpt: finding.excerpt ?? null,
    });
  }
  return { sources, numberOf };
}

/**
 * Keeps only citations whose number exists in `allowed` (a Set of numbers).
 * Removes unknown numbers instead of letting them point at nothing.
 * Returns { text, used: number[] (sorted, unique), invalid: number[] }.
 */
export function validateCitations(text, allowed) {
  const used = new Set();
  const invalid = [];
  const cleaned = String(text ?? "").replace(CITATION, (match, digits) => {
    const n = Number(digits);
    if (allowed.has(n)) {
      used.add(n);
      return match;
    }
    invalid.push(n);
    return "";
  });
  return {
    text: cleaned.replace(/ {2,}/g, " ").replace(/ +([.,;:!?])/g, "$1"),
    used: [...used].sort((a, b) => a - b),
    invalid,
  };
}

/** Sources that the validated text actually cites, in number order. */
export function citedSources(sources, usedNumbers) {
  const wanted = new Set(usedNumbers);
  return (Array.isArray(sources) ? sources : []).filter((source) => wanted.has(source.n));
}

/** Label for a citation, e.g. `"contrato.pdf", página 2, linhas 4–9 · confiança 91%` or the page title. */
export function formatSourceLine(source) {
  if (source.fileName) {
    const page = source.page ? `, página ${source.page}` : "";
    const lines =
      Number.isFinite(source.lineStart) && Number.isFinite(source.lineEnd)
        ? source.lineStart === source.lineEnd
          ? `, linha ${source.lineStart}`
          : `, linhas ${source.lineStart}–${source.lineEnd}`
        : "";
    const confidence = Number.isFinite(source.confidence) ? ` · confiança ${Math.round(source.confidence * 100)}%` : "";
    return `"${source.fileName}"${page}${lines}${confidence}`;
  }
  return source.label;
}

// [Fonte: "arquivo"], [Fonte: arquivo.pdf, página N], [Fonte: "arquivo", p. N] and the same with extra
// text such as "· OCR local" or "linhas 4–9". The file name is quoted or bare (no comma, no quote, no bracket).
const DOCUMENT_CITATION =
  / *\[Fonte:\s*(?:"([^"]+)"|([^,"\]]+))\s*(?:,\s*(?:página|pág\.?|pag\.?|p\.)\s*(\d+))?[^\]]*\]/gi;

const FILE_NAME = /\.[a-z0-9]{2,5}$/i;

/** Joins two lists of { fileName, page } without repeats. Used when an answer may cite earlier attachments. */
export function mergeDocumentPages(...lists) {
  const seen = new Set();
  const merged = [];
  for (const list of lists) {
    for (const item of Array.isArray(list) ? list : []) {
      const page = item?.page == null ? null : Number(item.page);
      const key = `${item?.fileName ?? ""}|${page}`;
      if (!item?.fileName || seen.has(key)) continue;
      seen.add(key);
      merged.push({ fileName: item.fileName, page });
    }
  }
  return merged;
}

/**
 * Checks the [Fonte: ...] citations of an answer against the pages that were really sent.
 * `known` is a list of { fileName, page } (page null for images). A citation with an unknown file,
 * or with a page that the file does not have, is removed and listed in `invalid`. A name with no file
 * extension ([Fonte: IBGE]) is not a file, so it stays, and so does the rest of the text as written.
 * Returns { text, invalid: string[] }.
 */
export function validateDocumentCitations(text, known) {
  const pagesByFile = new Map();
  for (const { fileName, page } of Array.isArray(known) ? known : []) {
    if (!pagesByFile.has(fileName)) pagesByFile.set(fileName, new Set());
    pagesByFile.get(fileName).add(page == null ? null : Number(page));
  }
  const invalid = [];
  const cleaned = String(text ?? "").replace(DOCUMENT_CITATION, (match, quoted, bare, pageDigits) => {
    const fileName = (quoted ?? bare ?? "").trim();
    const pages = pagesByFile.get(fileName);
    if (!pages && !FILE_NAME.test(fileName)) return match;
    const page = pageDigits ? Number(pageDigits) : null;
    const ok = pages && (page === null ? true : pages.has(page));
    if (ok) return match;
    invalid.push(page ? `${fileName}, página ${page}` : fileName);
    return "";
  });
  return { text: cleaned, invalid };
}
