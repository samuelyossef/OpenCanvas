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
export function buildDocumentIndex(pages) {
  const chunks = chunkPages(pages);
  if (chunks.length === 0) return null;
  return { index: buildBm25Index(chunks), chunks };
}

/** Findings for one subquestion from the document index. Empty when nothing matches. */
export function documentFindings(documentIndex, subquestion, k = DOC_PASSAGES_PER_SUBQUESTION) {
  if (!documentIndex) return [];
  return searchBm25(documentIndex.index, subquestion, k).map(({ chunk }) => ({
    key: `${DOC_KEY_PREFIX}${chunk.id}`,
    label: formatSourceLine({ fileName: chunk.fileName, page: chunk.page, confidence: chunk.confidence }),
    text: chunk.text.slice(0, 1200),
    confidence: chunk.confidence,
  }));
}
