// Pure helpers for the local OCR: deciding which PDF pages need OCR and building the text block
// that goes to the model, with the source of every line (file, page and confidence).
// No browser APIs here, so the Node test suite covers it directly.

/** A PDF page with fewer characters than this in its text layer is treated as scanned (needs OCR). */
export const OCR_MIN_TEXT_CHARS = 40;

/** Limit of pages per PDF sent to OCR, so a long scan does not stall the send. */
export const OCR_MAX_PAGES = 20;

/** Says whether the text layer of a PDF page is too thin to be the real content of the page. */
export function pageNeedsOcr(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim().length < OCR_MIN_TEXT_CHARS;
}

/** Mean recognition score (0 to 1) of the lines. Returns null when there are no lines. */
export function averageScore(lines) {
  const scores = lines.map((l) => Number(l.score)).filter((s) => Number.isFinite(s));
  if (scores.length === 0) return null;
  return scores.reduce((sum, s) => sum + s, 0) / scores.length;
}

/** Human label of a source, e.g. `"contrato.pdf", página 2` or `"foto.png"`. */
export function formatSourceLabel({ fileName, page }) {
  return page ? `"${fileName}", página ${page}` : `"${fileName}"`;
}

/**
 * Builds the text block sent to the model from the OCR results.
 * `results` is a list of { source: { fileName, page? }, lines: [{ text, score }] }.
 * Each source gets its own header with the origin and the average confidence, so the model
 * (and the person reading its answer) can tell where every piece of text came from.
 * Returns "" when no source has recognized text.
 */
export function buildOcrBlock(results) {
  const sections = results
    .map(({ source, lines }) => {
      const body = lines.map((l) => String(l.text).trim()).filter(Boolean);
      if (body.length === 0) return null;
      const avg = averageScore(lines);
      const confidence = avg === null ? "" : ` · confiança média ${Math.round(avg * 100)}%`;
      return `[Fonte: ${formatSourceLabel(source)} · OCR local${confidence}]\n${body.join("\n")}`;
    })
    .filter(Boolean);
  if (sections.length === 0) return "";
  return `Texto reconhecido por OCR local (PaddleOCR no navegador). Confira com a imagem quando houver dúvida. Ao usar um trecho na resposta ou no documento, cite a fonte entre colchetes, no formato [Fonte: "arquivo", página N].\n\n${sections.join("\n\n")}`;
}

/**
 * Sources that produced text, for the notices and for the chat message:
 * [{ label, confidence }] where confidence is 0 to 1, or null when there is no score.
 */
export function ocrSourceList(results) {
  return results
    .filter(({ lines }) => lines.some((l) => String(l.text).trim()))
    .map(({ source, lines }) => ({ label: formatSourceLabel(source), confidence: averageScore(lines) }));
}
