// Follow-up search with a rewritten question, used only when the document search finds nothing.
// The model turns the conversation into search words; this file decides when that is needed and how
// the words are checked. Pure: no model call here (services/documentQuery.js makes the call).
import { searchBm25, tokenize } from "./bm25.js";
import { documentFileNames, passagesAcross, requestedPage } from "./ragDocuments.js";

/** Characters of the document's first text that go into the rewrite prompt, so the model knows its language. */
export const DOCUMENT_SAMPLE_CHARS = 400;
/** Longest search string taken from the model. */
export const REWRITE_MAX_CHARS = 200;

const hasPage = (indexes, page) => indexes.some((ix) => ix.chunks.some((c) => c.page === page));

/**
 * True when the question finds nothing in any of the indexes. A question that names a page the document has is
 * not a miss, because the page is taken as it is. A question without any word to search is not a miss either.
 */
export function needsRewrite(indexes, question) {
  const live = (indexes || []).filter((ix) => ix?.chunks?.length);
  if (live.length === 0) return false;
  if (tokenize(question).length === 0) return false;
  const page = requestedPage(question);
  if (page && hasPage(live, page)) return false;
  return !live.some((ix) => searchBm25(ix.index, question, 1).length > 0);
}

/** The first text of the first document, for the rewrite prompt. */
export function documentSample(indexes) {
  const first = (indexes || []).find((ix) => ix?.chunks?.length)?.chunks[0];
  return String(first?.text ?? "").slice(0, DOCUMENT_SAMPLE_CHARS);
}

/** Prompt for the rewrite: the question, the last questions of the chat and a sample of the document. */
export function buildRewritePrompt({ question, recentQuestions = [], sample = "" }) {
  const earlier = recentQuestions.filter(Boolean).slice(-2);
  return [
    "Turn the user's question into search words for a document. The document is attached to this chat.",
    "Rules:",
    "- Write only the words, on one line, separated by spaces. No explanation, no quotes, no punctuation.",
    "- Use the language of the document (see the sample). Add synonyms and the key terms the question implies.",
    "- A follow-up question ('e o prazo disso?') takes its subject from the earlier questions.",
    "- At most 12 words.",
    "",
    earlier.length ? `Earlier questions in this chat:\n${earlier.map((q) => `- ${q}`).join("\n")}` : "",
    sample ? `Start of the document:\n${sample}` : "",
    `Question: ${question}`,
    "Search words:",
  ].filter((line) => line !== "").join("\n");
}

/** The search words the model wrote: first line only, plain text, at most REWRITE_MAX_CHARS. "" when none. */
export function cleanSearchTerms(text) {
  const line = String(text ?? "").split("\n").map((l) => l.trim()).find((l) => l) ?? "";
  const plain = line
    .replace(/^(search words|palavras de busca|palabras de búsqueda)\s*:\s*/i, "")
    .replace(/[`"'“”‘’*_#>[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.slice(0, REWRITE_MAX_CHARS).trim();
}

/**
 * Passages for a follow-up question. When the question finds nothing, `rewrite({ question, sample })` is asked for
 * search words once; they are used only if they find something. Otherwise the question is searched as it is, and
 * passagesAcross falls back to the page the question names or the start of the document. A rewrite that throws
 * is ignored. Returns the same [{ fileName, where, text }] as passagesAcross.
 */
export async function passagesWithRewrite({ indexes, question = "", recentQuestions = [], rewrite = null }) {
  const live = (indexes || []).filter((ix) => ix?.chunks?.length);
  // The file's own name ("manual-longo-teste-2.md") is not the subject: its words match the title, so they would
  // hide that nothing else in the question was found.
  const subject = withoutFileNames(question, live) || question;
  let searchTerms = subject;
  if (rewrite && needsRewrite(live, subject)) {
    const sample = documentSample(live);
    const words = await Promise.resolve()
      .then(() => rewrite({ question, recentQuestions, sample }))
      .then(cleanSearchTerms)
      .catch(() => "");
    if (words && !needsRewrite(live, words)) searchTerms = words;
  }
  return passagesAcross(live, question, searchTerms);
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The question without the names of the attached files, with or without their extension, and without any other file name. */
export function withoutFileNames(question = "", indexes = []) {
  let text = String(question);
  for (const ix of indexes) {
    for (const name of documentFileNames(ix)) {
      const base = name.replace(/\.[^.]+$/, "");
      for (const part of [name, base]) text = text.replace(new RegExp(escapeRegExp(part), "gi"), " ");
    }
  }
  return text.replace(/[\w-]+\.(md|txt|pdf|docx?|xlsx?|csv|pptx?|json)\b/gi, " ").replace(/\s+/g, " ").trim();
}
