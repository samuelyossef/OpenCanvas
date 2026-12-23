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

/** Bump when the chunk format changes, so old cached chunks are ignored. */
export const RAG_CACHE_VERSION = 1;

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
