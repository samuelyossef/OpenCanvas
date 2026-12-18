// Source list and citation checks for Deep Research and document answers.
// Pure: no browser APIs.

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

/** Label for a citation, e.g. `"contrato.pdf", página 2 · confiança 91%` or the page title. */
export function formatSourceLine(source) {
  if (source.fileName) {
    const page = source.page ? `, página ${source.page}` : "";
    const confidence = Number.isFinite(source.confidence) ? ` · confiança ${Math.round(source.confidence * 100)}%` : "";
    return `"${source.fileName}"${page}${confidence}`;
  }
  return source.label;
}
