// Splits OCR and text-layer lines into chunks for the local document index, with LangChain.js.
// Pure: no browser APIs, so the Node test suite covers it directly.

/** About 500 tokens at roughly 4 characters per token. */
export const CHUNK_TARGET_CHARS = 2000;

/** Rough token count for budgeting. Not a tokenizer. */
export function estimateTokens(text) {
  return Math.ceil(String(text ?? "").length / 4);
}

function averageOf(values) {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Builds chunks from pages. Input: [{ source: { fileName, page? }, origin: "text" | "ocr", lines: [{ text, score? }] }].
 * Lines are never split: the splitter only breaks between lines, and a longer line stays in its own chunk.
 * Output: [{ id, fileName, page, origin, confidence, text }], with `confidence` 0 to 1 or null.
 */
export async function chunkPages(pages, { targetChars = CHUNK_TARGET_CHARS } = {}) {
  // Loaded on first use, so LangChain stays out of the app's first download.
  const { RecursiveCharacterTextSplitter } = await import("@langchain/textsplitters");
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: targetChars,
    chunkOverlap: 0,
    separators: ["\n"],
    keepSeparator: false,
  });

  const chunks = [];
  for (const page of Array.isArray(pages) ? pages : []) {
    const { source = {}, origin = "ocr", lines = [] } = page;
    // Non-empty lines with their position (1-based, within the page) and OCR score.
    const kept = [];
    lines.forEach((line, index) => {
      const text = String(line?.text ?? "").replace(/\s*\n\s*/g, " ").trim();
      if (text) kept.push({ text, number: index + 1, score: Number(line?.score) });
    });
    if (kept.length === 0) continue;

    let next = 0;
    for (const text of await splitter.splitText(kept.map((line) => line.text).join("\n"))) {
      // Each chunk is a run of whole lines, in order.
      const own = kept.slice(next, next + text.split("\n").length);
      next += own.length;
      chunks.push({
        id: `c${chunks.length + 1}`,
        fileName: source.fileName ?? "",
        page: source.page ?? null,
        origin,
        confidence: averageOf(own.map((line) => line.score).filter(Number.isFinite)),
        // Line numbers of the first and last line in this chunk.
        lineStart: own[0].number,
        lineEnd: own.at(-1).number,
        // Every line number of this chunk, so an answer can point to the exact line.
        lineNumbers: own.map((line) => line.number),
        text,
      });
    }
  }
  return chunks;
}
