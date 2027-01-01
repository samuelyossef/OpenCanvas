// Text of an attached file that goes to the model in the first question. Short text goes whole. Long text
// used to be cut at the start, so the end never reached the model. Now the windows that match the question
// go in, in reading order, within the same limit. No dependencies: used by the services and the tests.

/** Size of each window when a long text is split. Small enough to keep a sentence whole in most cases. */
export const ATTACHMENT_WINDOW_CHARS = 2000;

/** Characters kept free per window for the newline and the "[…]" mark that joins the windows. */
const JOIN_RESERVE = 6;

const STOP_WORDS = new Set([
  "qual", "quais", "onde", "como", "quando", "quanto", "quantas", "quantos", "para", "pelo", "pela", "sobre",
  "esta", "este", "isso", "essa", "esse", "uma", "umas", "uns", "que", "com", "dos", "das", "nos", "nas",
  "the", "and", "what", "where", "which", "how", "with", "from", "that", "this", "about",
]);

/** Lowercase words of four letters or more, without accents, minus the common ones. */
export function questionTerms(question = "") {
  const words = String(question)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .match(/[a-z0-9]{4,}/g) || [];
  return [...new Set(words.filter((w) => !STOP_WORDS.has(w)))];
}

const plainLower = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * { body, truncated, total }: `body` is the text to send, at most `limit` characters. When the text is longer,
 * the windows that share words with `question` go in (the first window always does), joined with "[…]" where
 * something was left out. With no question words, the result is the start of the text, as before.
 */
export function attachmentBody(text = "", question = "", limit = 24000, windowChars = ATTACHMENT_WINDOW_CHARS) {
  const source = String(text);
  if (source.length <= limit) return { body: source, truncated: false, total: source.length };

  const windows = [];
  for (let start = 0; start < source.length; start += windowChars) {
    windows.push(source.slice(start, start + windowChars));
  }
  const terms = questionTerms(question);
  const scores = windows.map((w) => {
    const low = plainLower(w);
    return terms.reduce((sum, term) => sum + (low.includes(term) ? 1 : 0), 0);
  });

  const order = windows.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  const chosen = new Set([0]);
  let used = windows[0].length;
  for (const i of order) {
    if (chosen.has(i)) continue;
    // Each added window can also bring a newline and a "[…]" mark (at most 6 characters) into the body.
    if (used + windows[i].length + JOIN_RESERVE > limit) continue;
    chosen.add(i);
    used += windows[i].length + JOIN_RESERVE;
  }

  const parts = [];
  let previous = -2;
  for (const i of [...chosen].sort((a, b) => a - b)) {
    if (i !== previous + 1 && parts.length > 0) parts.push("[…]");
    parts.push(windows[i]);
    previous = i;
  }
  return { body: parts.join("\n"), truncated: true, total: source.length };
}
