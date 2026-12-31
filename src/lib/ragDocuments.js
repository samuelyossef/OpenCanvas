// Document search for Deep Research: OCR pages become chunks, chunks go into a BM25 index,
// and each subquestion gets the best matching passages as findings. Pure: no browser APIs.
import { buildBm25Index, searchBm25 } from "./bm25.js";
import { chunkPages } from "./ragChunks.js";
import { formatSourceLine } from "./citations.js";

/** Key prefix for document sources. The chat shows these without a link. */
export const DOC_KEY_PREFIX = "doc:";

/** Passages from each subquestion's search, best first. */
export const DOC_PASSAGES_PER_SUBQUESTION = 4;

/**
 * Builds the index from OCR pages: [{ source: { fileName, page? }, origin, lines: [{ text, score? }] }].
 * Returns { index, chunks } or null when there is no text to search.
 */
export async function buildDocumentIndex(pages) {
  const chunks = await chunkPages(pages);
  if (chunks.length === 0) return null;
  return { index: buildBm25Index(chunks), chunks };
}

/** Findings for one subquestion from the document index. Empty when nothing matches. */
export function documentFindings(documentIndex, subquestion, k = DOC_PASSAGES_PER_SUBQUESTION) {
  if (!documentIndex) return [];
  return searchBm25(documentIndex.index, subquestion, k).map(({ chunk }) => {
    const excerpt = chunk.text.slice(0, 1200);
    return {
      key: `${DOC_KEY_PREFIX}${chunk.id}`,
      label: formatSourceLine(chunk),
      text: excerpt,
      excerpt,
      confidence: chunk.confidence,
    };
  });
}

/**
 * Where in a chunk the answer is. Returns one of:
 * - { kind: "line", number, excerpt }: a line is clearly the best match (number = line in the page, 1-based);
 * - { kind: "table", excerpt }: the best match is a table header, so the whole table is the source;
 * - { kind: "passage", excerpt }: no line is clearly the match, so the whole chunk is the source.
 */
const LAYOUT_WORDS = new Set(["pagina", "linha", "tabela", "trecho", "documento"]);

// Lowercase without accents, so "decisao" matches "Decisão" in the document.
const foldText = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function pinpointLine(chunk, question = "") {
  const lines = String(chunk?.text ?? "").split("\n");
  // Words that name the layout ("página", "linha", "tabela") match every page header and do not find the answer.
  const words = [...new Set(foldText(question).match(/[\p{L}\p{N}]{3,}/gu) || [])].filter((w) => !LAYOUT_WORDS.has(w));
  let best = 0;
  let bestScore = -1;
  lines.forEach((line, i) => {
    // Headings ("## Página 2") are not content: they never win a match.
    if (line.trimStart().startsWith("#")) return;
    const lower = foldText(line);
    // Words matched first; on a tie, a line with numbers (a value or a table row) beats a header.
    const score = words.filter((w) => lower.includes(w)).length * 2 + (/\d/.test(line) ? 1 : 0);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  const passage = { kind: "passage", excerpt: lines.join("\n") };
  // Nothing in the chunk matches: the whole chunk is the source.
  if (bestScore <= 0) return passage;
  // A table row (header or value) is cited as its whole table: the header alone is not the answer.
  const isRow = (i) => lines[i]?.trimStart().startsWith("|");
  if (isRow(best)) {
    let start = best;
    while (start > 0 && isRow(start - 1)) start -= 1;
    const table = [];
    for (let i = start; i < lines.length && isRow(i); i += 1) table.push(lines[i]);
    return { kind: "table", excerpt: table.join("\n") };
  }
  const known = Array.isArray(chunk?.lineNumbers) ? chunk.lineNumbers[best] : undefined;
  const number = Number.isFinite(known) ? known : (chunk?.lineStart ?? 1) + best;
  return { kind: "line", number, excerpt: lines.slice(Math.max(0, best - 1), best + 2).join("\n") };
}

/** Bump when the chunk format changes, so old cached chunks are ignored. v2: chunks keep lineNumbers. */
export const RAG_CACHE_VERSION = 2;

/**
 * Stable key for a set of attached files: same files in the same order give the same key.
 * Uses name, size and last-modified time, so a changed file gets a new key.
 */
export function documentSetKey(files) {
  const parts = (files || [])
    .map((f) => `${f?.name ?? ""}|${f?.size ?? 0}|${f?.lastModified ?? 0}`)
    .sort();
  return `v${RAG_CACHE_VERSION}:${parts.join(";")}`;
}

/** Rebuilds the search index from stored chunks, without OCR pages. Null when there are no chunks. */
export function indexFromChunks(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) return null;
  return { index: buildBm25Index(chunks), chunks };
}
