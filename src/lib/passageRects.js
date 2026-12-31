// Finds where a cited passage is on a PDF page, from the pieces of text of the page and their boxes.
// Pure: no browser APIs. Boxes are { x, y, width, height }, from the top left corner of the page.
import { passageForClaim } from "./citationView.js";

/** Part of the quoted words that must be on the page, in order, to accept a place. */
const MIN_MATCH = 0.6;
/** Words the page may have between two quoted ones (a cell mark, a footnote number). */
const MAX_SKIP = 3;

const fold = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const WORD = /[\p{L}\p{M}\p{N}]+(?:[.,]\d+)*/gu;
const wordsOf = (text) => fold(text).match(WORD) ?? [];

/**
 * Words of the page, each with its box. A piece of text may bring the box of every character (`chars`);
 * without them it is split in proportion.
 */
function placeWords(runs) {
  return runs.flatMap(({ text, rect, chars }) => {
    const raw = String(text ?? "");
    const boxOf = ({ index, 0: word }) => {
      const own = chars?.length === raw.length ? chars.slice(index, index + word.length).filter((c) => c.width > 0) : [];
      if (own.length) return { ...own.reduce(union), y: rect.y, height: rect.height };
      return { ...rect, x: rect.x + (rect.width * index) / raw.length, width: (rect.width * word.length) / raw.length };
    };
    return [...raw.matchAll(WORD)].map((m) => ({ word: fold(m[0]), rect: boxOf(m) }));
  });
}

const bottom = (r) => r.y + r.height;
const right = (r) => r.x + r.width;

function sameLine(a, b) {
  const shared = Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y);
  return shared > Math.min(a.height, b.height) / 2;
}

function union(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(right(a), right(b)) - x, height: Math.max(bottom(a), bottom(b)) - y };
}

/** Items of the page grouped in lines, from top to bottom and left to right. */
function toLines(items) {
  const lines = [];
  for (const item of [...items].sort((a, b) => a.rect.y - b.rect.y)) {
    const line = lines.find((l) => sameLine(l[0].rect, item.rect));
    if (line) line.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => line.sort((a, b) => a.rect.x - b.rect.x));
}

/** The place where most of the quoted words follow each other: { score, words }. */
function bestPlace(placed, quoted) {
  let best = { score: 0, words: [] };
  for (let start = 0; start < placed.length; start += 1) {
    const words = [];
    let q = 0;
    let skipped = 0;
    for (let i = start; i < placed.length && q < quoted.length && skipped <= MAX_SKIP; i += 1) {
      const at = quoted.slice(q, q + MAX_SKIP + 1).indexOf(placed[i].word);
      if (at < 0) {
        if (!words.length) break;
        skipped += 1;
        continue;
      }
      words.push(placed[i]);
      q += at + 1;
      skipped = 0;
    }
    const score = words.length / quoted.length;
    if (score > best.score) best = { score, words };
    if (score === 1) break;
  }
  return best;
}

const PIECE_WORDS = 4;
const MIN_PIECE = 2;

/**
 * The quoted words found in pieces: each piece of up to PIECE_WORDS words is a run of the page's words in the
 * same order, wherever it is. { score, words } with the words of the pieces that were found.
 */
function byPieces(placed, quoted) {
  const words = [];
  let matched = 0;
  for (let start = 0; start < quoted.length; start += PIECE_WORDS) {
    const piece = quoted.slice(start, start + PIECE_WORDS);
    let bestAt = -1;
    let bestLength = 0;
    for (let i = 0; i < placed.length && bestLength < piece.length; i += 1) {
      let k = 0;
      while (k < piece.length && i + k < placed.length && placed[i + k].word === piece[k]) k += 1;
      if (k > bestLength) {
        bestLength = k;
        bestAt = i;
      }
    }
    if (bestLength >= Math.min(MIN_PIECE, piece.length)) {
      matched += bestLength;
      words.push(...placed.slice(bestAt, bestAt + bestLength));
    }
  }
  return { score: matched / quoted.length, words };
}

function find(runs, quote) {
  const quoted = wordsOf(quote);
  if (!quoted.length) return [];
  const placed = placeWords(runs);
  // The order of the file follows columns; the order on the page follows table rows; a passage over two columns
  // is in neither, so its pieces of a few words are found one by one. The one that covers most of the quote wins.
  const candidates = [
    bestPlace(placed, quoted),
    bestPlace(toLines(placed).flat(), quoted),
    byPieces(placed, quoted),
  ];
  const best = candidates.reduce((a, b) => (b.score > a.score ? b : a));
  if (best.score < MIN_MATCH) return [];
  return toLines(best.words).map((line) => line.map((w) => w.rect).reduce(union));
}

/**
 * Boxes to highlight, one per line, or [] when the passage is not on the page.
 * `runs` is the text of the page: [{ text, rect, chars? }]. `quote` is the passage the reference shows; without
 * it, or when it is not found, the line of the page that best backs `claim` (the sentence that cites it).
 */
export function locatePassage(runs, { quote = "", claim = "" }) {
  const found = find(runs, quote);
  if (found.length || !claim) return found;
  const page = toLines(runs.filter((r) => String(r.text ?? "").trim())).map((line) => line.map((r) => r.text).join(" "));
  return find(runs, passageForClaim(page.join("\n"), claim).quote);
}
