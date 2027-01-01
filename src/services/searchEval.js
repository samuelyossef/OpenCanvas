// Evaluation of the search in long documents (dev page /?eval=decisions). Pure: runs in Node.
import { buildDocumentIndex } from "../lib/ragDocuments.js";
import { passagesWithRewrite } from "../lib/ragRewrite.js";

/** One index per document, as the app keeps them. `docs` is { fileName: text }. */
export function buildSearchIndexes(docs) {
  return Promise.all(
    Object.entries(docs).map(([fileName, text]) =>
      buildDocumentIndex([{ source: { fileName }, origin: "text", lines: text.split(/\r?\n/).map((line) => ({ text: line })) }])
    )
  );
}

/** Whether the expected text is among the passages by words (bm25) and after `rank` (null = no answer). */
export async function runSearchCase(indexes, { question, expect }, rank = null) {
  const holds = (passages) => passages.some((passage) => passage.text.includes(expect));
  const bm25 = holds(await passagesWithRewrite({ indexes, question }));
  if (!rank) return { bm25, ranked: null };
  let answered = false;
  const passages = await passagesWithRewrite({
    indexes,
    question,
    rank: async (args) => {
      const scores = await rank(args);
      answered = Boolean(scores?.some((score) => score !== null));
      return scores;
    },
  });
  return { bm25, ranked: answered ? holds(passages) : null };
}
