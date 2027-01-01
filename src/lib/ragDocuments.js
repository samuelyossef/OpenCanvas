// Document search for Deep Research: OCR pages become chunks, chunks go into a BM25 index,
// and each subquestion gets the best matching passages as findings. Pure: no browser APIs.
import { buildBm25Index, searchBm25, tokenize } from "./bm25.js";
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

/** Share of the subquestion's words that the best passage has, from 0 to 1. Scale-free, unlike the BM25 score. */
export const DOCUMENT_ANSWER_SHARE = 0.6;

/**
 * True when the attached documents answer the subquestion on their own: the best passage holds most of its
 * words. Then the worker skips the web search. Needs at least two words, so one common word never counts.
 */
export function documentAnswers(documentIndex, subquestion = "") {
  if (!documentIndex) return false;
  const terms = [...new Set(tokenize(subquestion))];
  if (terms.length < 2) return false;
  const best = searchBm25(documentIndex.index, subquestion, 1)[0];
  if (!best) return false;
  const words = new Set(tokenize(best.chunk.text));
  const hits = terms.filter((t) => words.has(t)).length;
  return hits / terms.length >= DOCUMENT_ANSWER_SHARE;
}

/** Findings for one subquestion from the document index. Empty when nothing matches. */
export function documentFindings(documentIndex, subquestion, k = DOC_PASSAGES_PER_SUBQUESTION) {
  if (!documentIndex) return [];
  return searchBm25(documentIndex.index, subquestion, k).map(({ chunk }) => {
    // The whole chunk (about 500 tokens), not a cut: a cut can drop the sentence that answers.
    return {
      key: `${DOC_KEY_PREFIX}${chunk.id}`,
      label: formatSourceLine(chunk),
      text: chunk.text,
      excerpt: chunk.text,
      confidence: chunk.confidence,
    };
  });
}

/** Names of the attached files in the index, in order, without repeats. */
export function documentFileNames(documentIndex) {
  return [...new Set((documentIndex?.chunks || []).map((c) => c.fileName).filter(Boolean))];
}

/** A document this short goes to the model whole with a follow-up question. */
export const WHOLE_DOCUMENT_CHARS = 24000;
/** Longer documents: the best chunks for a follow-up question, at most this many and this many characters. */
export const FOLLOW_UP_CHUNKS = 6;
export const FOLLOW_UP_CHARS = 24000;

const pageLabel = (chunk) => (chunk.page ? `página ${chunk.page}` : "trecho");

/**
 * Passages of an attached document for a follow-up question: full chunks, never a few lines.
 * A short document goes in whole, in reading order. A long one gives its best chunks, best first, within
 * FOLLOW_UP_CHUNKS and FOLLOW_UP_CHARS (the first chunk always goes in). Returns
 * [{ fileName, where, text }]; `where` is the line for a clear match and the page otherwise, for the citation.
 */
export function followUpPassages(documentIndex, question = "") {
  return passagesAcross([documentIndex], question);
}

/** Documents of one conversation that a follow-up question searches, at most this many. */
export const CONVERSATION_DOCUMENTS = 4;

/**
 * Keys of the documents a conversation attached, most recent first, without `exclude`. `messages` are the
 * chat's messages; each may carry the documentKey of the document it attached or was answered from.
 */
export function recentDocumentKeys(messages = [], { exclude = null, limit = CONVERSATION_DOCUMENTS } = {}) {
  const keys = [];
  for (const message of [...(messages || [])].reverse()) {
    const key = message?.documentKey;
    if (!key || key === exclude || keys.includes(key)) continue;
    keys.push(key);
    if (keys.length >= limit) break;
  }
  return keys;
}

/**
 * Chunks of one document for a follow-up question, best first. A page the question names comes first.
 * `searchTerms` (default: the question) is what the words are matched with; the page still comes from the question.
 */
function rankedChunks(documentIndex, question, searchTerms = question) {
  const ranked = searchBm25(documentIndex.index, searchTerms, documentIndex.chunks.length).map(({ chunk }) => chunk);
  const page = requestedPage(question);
  // A question that names a page ("a segunda página") is about that page, even when the words match elsewhere.
  const onPage = page ? documentIndex.chunks.filter((c) => c.page === page) : [];
  if (onPage.length > 0) return [...ranked.filter((c) => c.page === page), ...onPage.filter((c) => !ranked.includes(c))];
  // Nothing matched: spread the chunks over the whole document (first, last, middle...), not only its start.
  return ranked.length > 0 ? ranked : spreadOrder(documentIndex.chunks);
}

/** Chunks in an order that covers the document evenly: the first, the last, the middle, then the quarters. */
export function spreadOrder(chunks = []) {
  const n = chunks.length;
  if (n <= 2) return chunks;
  const order = [0, n - 1];
  const queue = [[0, n - 1]];
  while (queue.length) {
    const [a, b] = queue.shift();
    if (b - a < 2) continue;
    const mid = Math.floor((a + b) / 2);
    order.push(mid);
    queue.push([a, mid], [mid, b]);
  }
  return order.map((i) => chunks[i]);
}

function passageOf(chunk, searchTerms) {
  const found = pinpointLine(chunk, searchTerms);
  const where = found.kind === "line" ? `${pageLabel(chunk)}, linha ${found.number}`
    : found.kind === "table" ? `${pageLabel(chunk)}, tabela`
    : pageLabel(chunk);
  return { fileName: chunk.fileName, where, text: chunk.text };
}

/**
 * Passages of several attached documents (one indexes array, most recent first) for a follow-up question, in
 * one budget. A set that is short in total goes in whole, document by document. A longer one takes turns:
 * the best chunk of each document, then the second best of each, and so on, within FOLLOW_UP_CHUNKS and
 * FOLLOW_UP_CHARS (the first chunk always goes in), so every document is searched.
 */
export function passagesAcross(documentIndexes, question = "", searchTerms = question) {
  const indexes = withChunks(documentIndexes);
  if (indexes.length === 0) return [];
  if (!isLongSet(indexes)) {
    return indexes.flatMap((ix) => ix.chunks.map((chunk) => ({ fileName: chunk.fileName, where: pageLabel(chunk), text: chunk.text })));
  }
  return passagesFrom(candidateChunks(indexes, question, searchTerms), searchTerms);
}

const withChunks = (documentIndexes) => (documentIndexes || []).filter((ix) => ix?.chunks?.length);

/** True when the documents together are too long to go whole, so their chunks have to be picked. */
export function isLongSet(documentIndexes) {
  const total = withChunks(documentIndexes).reduce((sum, ix) => sum + ix.chunks.reduce((s, c) => s + c.text.length, 0), 0);
  return total > WHOLE_DOCUMENT_CHARS;
}

/** Best chunks by the words, taking turns between documents, at most `limit`. */
export function candidateChunks(documentIndexes, question = "", searchTerms = question, limit = FOLLOW_UP_CHUNKS) {
  const lists = withChunks(documentIndexes).map((ix) => rankedChunks(ix, question, searchTerms));
  const longest = Math.max(0, ...lists.map((list) => list.length));
  const picked = [];
  for (let round = 0; round < longest; round += 1) {
    for (const list of lists) {
      if (list[round] && picked.length < limit) picked.push(list[round]);
    }
  }
  return picked;
}

/** Passages of the chunks, in the order given, within FOLLOW_UP_CHUNKS and FOLLOW_UP_CHARS (the first always goes in). */
export function passagesFrom(chunks, searchTerms = "") {
  const picked = [];
  let chars = 0;
  for (const chunk of chunks) {
    if (picked.length >= FOLLOW_UP_CHUNKS) break;
    if (picked.length > 0 && chars + chunk.text.length > FOLLOW_UP_CHARS) break;
    picked.push(chunk);
    chars += chunk.text.length;
  }
  return picked.map((chunk) => passageOf(chunk, searchTerms));
}

// Ordinals before "página" / "page" / "página" in pt, es and en, so "a segunda página" finds page 2.
const ORDINAL_PAGES = {
  primeira: 1, primeiro: 1, primera: 1, first: 1,
  segunda: 2, segundo: 2, second: 2,
  terceira: 3, terceiro: 3, tercera: 3, tercero: 3, third: 3,
  quarta: 4, quarto: 4, cuarta: 4, cuarto: 4, fourth: 4,
  quinta: 5, quinto: 5, fifth: 5,
  sexta: 6, sexto: 6, sixth: 6,
  setima: 7, setimo: 7, septima: 7, septimo: 7, seventh: 7,
  oitava: 8, oitavo: 8, octava: 8, octavo: 8, eighth: 8,
  nona: 9, nono: 9, novena: 9, noveno: 9, ninth: 9,
  decima: 10, decimo: 10, tenth: 10,
};

/** The page the question asks for ("página 3", "a segunda página", "page 2"), or null. */
export function requestedPage(question = "") {
  const text = foldText(question);
  const digits = text.match(/\b(?:pagina|page)\s+(\d{1,4})\b/);
  if (digits) return Number(digits[1]);
  const word = text.match(/\b([a-z]+)\s+(?:pagina|page)\b/);
  return word && ORDINAL_PAGES[word[1]] ? ORDINAL_PAGES[word[1]] : null;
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
