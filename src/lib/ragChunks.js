// Splits OCR and text-layer lines into chunks for the local document index.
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
 * Lines are never split; a chunk closes before it would exceed the target size.
 * Output: [{ id, fileName, page, origin, confidence, text }], with `confidence` 0 to 1 or null.
 */
export function chunkPages(pages, { targetChars = CHUNK_TARGET_CHARS } = {}) {
  const chunks = [];
  for (const page of Array.isArray(pages) ? pages : []) {
    const { source = {}, origin = "ocr", lines = [] } = page;
    let buffer = [];
    let length = 0;
    let scores = [];
    let firstLine = null;
    let lastLine = null;

    const flush = () => {
      if (buffer.length === 0) return;
      chunks.push({
        id: `c${chunks.length + 1}`,
        fileName: source.fileName ?? "",
        page: source.page ?? null,
        origin,
        confidence: averageOf(scores),
        // Line numbers (1-based, within the page) of the first and last line in this chunk.
        lineStart: firstLine,
        lineEnd: lastLine,
        text: buffer.join("\n"),
      });
      buffer = [];
      length = 0;
      scores = [];
      firstLine = null;
      lastLine = null;
    };

    lines.forEach((line, index) => {
      const text = String(line?.text ?? "").trim();
      if (!text) return;
      if (buffer.length > 0 && length + text.length > targetChars) flush();
      if (firstLine === null) firstLine = index + 1;
      lastLine = index + 1;
      buffer.push(text);
      length += text.length + 1;
      const score = Number(line?.score);
      if (Number.isFinite(score)) scores.push(score);
    });
    flush();
  }
  return chunks;
}
