// Turns the citations written in an answer ([2], [Fonte: "a.pdf", página 2]) into the numbered
// references the screen shows, and finds the passage that backs each claim. Pure: no browser APIs.

/** Longest passage kept with a source. It is saved with the chat in localStorage. */
export const MAX_EXCERPT_CHARS = 1200;

const MAX_QUOTE_CHARS = 170;
const MAX_LEAD_CHARS = 60;
const MAX_SNIPPET_CHARS = 240;

// [1] or [1, 3], but not the label of a link: [1](https://...).
const NUMBERS = String.raw`\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\](?!\()`;
// ["a.pdf", página 2, linha 1], [a.pdf, página 2, tabela], [Fonte: "a.pdf", p. 2]. The file needs an extension.
const DOCUMENT = String.raw`\[(?:(?:fontes?|sources?|fuentes?):\s*)?(?:["“]([^"”\[\]]+\.[a-z0-9]{2,5})["”]|([^,"“”\[\]]+\.[a-z0-9]{2,5}))(?:\s*,?\s*(?:p[áa]gina|p[áa]g\.?|page|p\.)\s*(\d+))?[^\[\]]*\](?!\()`;

const citationRegex = () => new RegExp(`${NUMBERS}|${DOCUMENT}`, "gi");

const LINE_NUMBER = /(?:linhas?|lines?|l[íi]neas?)\s*(\d+)/i;

/** Citations of a text, in order: { raw, start, end, numbers } or { raw, start, end, fileName, page, line? }. */
export function findCitations(text) {
  return [...String(text ?? "").matchAll(citationRegex())].map((m) => {
    const at = { raw: m[0], start: m.index, end: m.index + m[0].length };
    if (m[1]) return { ...at, numbers: m[1].split(",").map(Number) };
    const name = m[2] ?? m[3];
    const line = m[0].slice(m[0].indexOf(name) + name.length).match(LINE_NUMBER);
    return { ...at, fileName: name.trim(), page: m[4] ? Number(m[4]) : null, ...(line ? { line: Number(line[1]) } : {}) };
  });
}

const samePage = (source, cite) => source.fileName === cite.fileName && (source.page ?? null) === cite.page;
const sameLineNumber = (source, cite) => (source.line ?? null) === (cite.line ?? null);

/** The source of a citation: the one of its line, or else one saved for the whole page. */
const sourceFor = (sources, cite) =>
  sources.find((s) => samePage(s, cite) && sameLineNumber(s, cite)) ??
  sources.find((s) => samePage(s, cite) && s.line == null);

/**
 * Splits a text at its citations: [{ text, start }] and [{ source, start }].
 * A citation that matches no source stays as written.
 */
export function splitCitations(text, sources = []) {
  const raw = String(text ?? "");
  const parts = [];
  let last = 0;
  const pushText = (end) => {
    if (end > last) parts.push({ text: raw.slice(last, end), start: last });
  };
  for (const cite of sources.length ? findCitations(raw) : []) {
    const found = cite.numbers
      ? cite.numbers.map((n) => sources.find((s) => s.index === n))
      : [sourceFor(sources, cite)];
    if (!found.every(Boolean)) continue;
    // The space before the marker goes away: the reference has its own margin.
    pushText(cite.start - (raw.slice(last, cite.start).match(/ +$/)?.[0].length ?? 0));
    for (const source of found) parts.push({ source, start: cite.start });
    last = cite.end;
  }
  pushText(raw.length);
  return parts;
}

/** The sentence a citation at `position` supports, without other citations and Markdown marks. */
export function claimBefore(text, position) {
  const before = String(text ?? "")
    .slice(0, position)
    .replace(citationRegex(), "")
    .replace(/[*_`#]/g, "");
  const sentences = before.split(/(?<=[.!?;])\s+|\n+/).filter((s) => /[\p{L}\p{N}]/u.test(s));
  return (sentences.at(-1) ?? "").trim();
}

const fold = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const wordsOf = (s) => new Set(fold(s).match(/\p{L}{4,}/gu) || []);
const numbersOf = (s) => new Set(String(s).match(/\d(?:[\d.,]*\d)?/g) || []);

/** How well a passage backs a claim: a shared number counts more than a shared word. */
export function overlap(claim, passage) {
  const words = wordsOf(passage);
  const numbers = numbersOf(passage);
  let score = 0;
  for (const w of wordsOf(claim)) if (words.has(w)) score += 1;
  for (const n of numbersOf(claim)) if (numbers.has(n)) score += n.length > 1 ? 3 : 1;
  return score;
}

/** "Total: R$ 37,50" backs a claim that has both the label and the number, better than a line it only shares words with. */
function statesPair(claim, line) {
  const pair = line.match(/^([^:]{1,60}):\s+(.+)$/);
  if (!pair) return false;
  const words = wordsOf(claim);
  const numbers = numbersOf(claim);
  return [...wordsOf(pair[1])].some((w) => words.has(w)) && [...numbersOf(pair[2])].some((n) => numbers.has(n));
}
const PAIR_SCORE = 3;

const isRow = (line) => line.startsWith("|");
const isRule = (line) => /^\|[\s:|-]+$/.test(line);

/** A Markdown line as the card shows it: table cells separated by dots, no marks. */
function plain(line) {
  const clean = line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^(?:#{1,6}|>|[-*•])\s+/, "")
    .replace(/[*`]/g, "");
  const cells = isRow(line) ? clean.split("|").map((c) => c.trim()).filter(Boolean).join(" · ") : clean;
  return cells.replace(/\s+/g, " ").trim();
}

const cut = (s, max) => (s.length > max ? `${s.slice(0, max).trimEnd()}…` : s);

/**
 * What the card shows of a source: { snippet, quote }. The quote is text of the source that shares enough
 * numbers or words with the claim. Without one there is only the start of the source, with no highlight.
 */
export function passageForClaim(excerpt, claim) {
  const units = [];
  let header = "";
  for (const line of String(excerpt ?? "").split("\n").map((l) => l.trim())) {
    if (!isRow(line)) header = "";
    if (!line || isRule(line)) continue;
    if (isRow(line)) {
      const text = plain(line);
      if (header) units.push({ text, lead: header });
      else {
        header = text;
        units.push({ text, lead: "" });
      }
      continue;
    }
    for (const sentence of plain(line).split(/(?<=[.!?])\s+/)) if (sentence) units.push({ text: sentence });
  }
  if (!units.length) return { snippet: "", quote: "" };

  let best = -1;
  let bestScore = 2; // One shared number, or three shared words.
  units.forEach((unit, i) => {
    const score = overlap(claim, unit.text) + (statesPair(claim, unit.text) ? PAIR_SCORE : 0);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  if (best < 0) return { snippet: cut(units.map((u) => u.text).join(" "), MAX_SNIPPET_CHARS), quote: "" };

  const quote = units[best].text.slice(0, MAX_QUOTE_CHARS).trimEnd();
  const before = units[best].lead ?? units[best - 1]?.text ?? "";
  // A long lead keeps its end, next to the quote, so the quote is never pushed out of the card.
  const lead = before.length > MAX_LEAD_CHARS ? `…${before.slice(-MAX_LEAD_CHARS).trimStart()}` : before;
  const clipped = quote.length < units[best].text.length;
  const after = clipped ? "" : units[best + 1]?.text ?? "";
  const snippet = [lead, clipped ? `${quote}…` : quote, cut(after, MAX_LEAD_CHARS)].filter(Boolean).join(" ");
  return { snippet, quote };
}

/** What the card of a source shows: the cited line when the answer named it, else the part that backs the claim. */
export function shownPassage(source, claim) {
  return source.quote ? { snippet: source.quote, quote: source.quote } : passageForClaim(source.excerpt, claim);
}

/**
 * The cited line of a page: { excerpt, quote }, with the lines around it in the excerpt. Null when none of
 * the passages has that line. The quote is the document's own words, so it is found even when the answer is
 * in another language.
 */
function citedLine(passages, line) {
  for (const passage of passages) {
    const lines = String(passage.text ?? "").split("\n");
    const at = passage.lineNumbers ? passage.lineNumbers.indexOf(line) : line - (passage.lineStart ?? 1);
    // A heading is no passage, and a table row belongs to its whole table: both stay with the page.
    if (at < 0 || at >= lines.length || /^\s*[#|]/.test(lines[at])) continue;
    let quote = plain(lines[at].trim());
    // A short line ("Agent Skills") marks little: the next one goes with it.
    if (quote.length < MAX_LEAD_CHARS && lines[at + 1]) quote = `${quote} ${plain(lines[at + 1].trim())}`.trim();
    if (!quote) continue;
    return { excerpt: lines.slice(Math.max(0, at - 1), at + 3).join("\n"), quote: quote.slice(0, MAX_QUOTE_CHARS).trimEnd() };
  }
  return null;
}

/**
 * Sources for the document citations of an answer, one per file, page and line, numbered after `firstIndex - 1`.
 * `passages` are the pages that were really read: [{ fileName, page, text }]. With `passages` null (an older
 * message, or a Canvas document) every citation gets a source, without an excerpt.
 */
export function documentCitationSources(text, { passages = null, firstIndex = 1, extra = {} } = {}) {
  const sources = [];
  for (const cite of findCitations(text)) {
    if (cite.numbers) continue;
    const own = (passages ?? []).filter((p) => p.fileName === cite.fileName && (cite.page === null || p.page === cite.page));
    if (passages && !own.length) continue;
    const claim = claimBefore(text, cite.start);
    const best = own.reduce((a, b) => (a && overlap(claim, a.text) >= overlap(claim, b.text) ? a : b), null);
    const atLine = cite.line ? citedLine(own, cite.line) : null;
    const excerpt = (atLine?.excerpt ?? best?.text)?.slice(0, MAX_EXCERPT_CHARS) ?? null;
    // A line that was not found in the passages is only its page.
    const place = { ...cite, line: !passages || atLine ? (cite.line ?? null) : null };
    const known = sources.find((s) => samePage(s, place) && sameLineNumber(s, place));
    if (known) {
      // Another part of the same page backs this claim: both stay in the source.
      if (excerpt && !known.excerpt?.includes(excerpt)) known.excerpt = `${known.excerpt}\n${excerpt}`;
      continue;
    }
    const page = cite.page === null ? "" : `, página ${cite.page}`;
    const line = place.line ? `, linha ${place.line}` : "";
    sources.push({
      index: firstIndex + sources.length,
      uri: `doc:${cite.fileName}#${cite.page ?? ""}${place.line ? `:${place.line}` : ""}`,
      title: `"${cite.fileName}"${page}${line}`,
      domain: "documento",
      fileName: cite.fileName,
      page: cite.page,
      excerpt,
      ...(place.line ? { line: place.line } : {}),
      ...(atLine ? { quote: atLine.quote } : {}),
      ...extra,
    });
  }
  return sources;
}

/** Removes citations of a page that a known document does not have: the model made them up. */
export function dropUnreadPages(text, passages) {
  const raw = String(text ?? "");
  let out = "";
  let last = 0;
  for (const cite of findCitations(raw)) {
    if (cite.numbers || cite.page === null) continue;
    const pages = passages.filter((p) => p.fileName === cite.fileName).map((p) => p.page);
    if (!pages.length || pages.includes(cite.page)) continue;
    out += raw.slice(last, cite.start).replace(/ +$/, "");
    last = cite.end;
  }
  return out + raw.slice(last);
}

/** Adds the document citations that the saved sources do not cover (older messages, Canvas documents). */
export function withDocumentCitations(text, sources = []) {
  const list = sources.map((s, i) => ({ ...s, index: s.index ?? i + 1 }));
  const firstIndex = Math.max(0, ...list.map((s) => s.index)) + 1;
  const missing = documentCitationSources(text).filter((s) => !sourceFor(list, s));
  return [...list, ...missing.map((s, i) => ({ ...s, index: firstIndex + i }))];
}

/**
 * The first sentence of an answer that cites `source`, so its place in the original can be shown from the
 * list of sources too. "" when the text does not cite it.
 */
export function claimForSource(text, sources, source) {
  const cited = splitCitations(text, sources).find((part) => part.source?.index === source.index);
  return cited ? claimBefore(text, cited.start) : "";
}

/** A document source with what its viewer needs to open the cited place: file, page and passage. */
export function citedPlace(source, claim) {
  const { fileName, page } = describeSource(source);
  return { ...source, fileName, page, claim, quote: shownPassage(source, claim).quote };
}

/**
 * Research saves document sources with only a label. This adds the stored document they come from.
 * `files` are the names that document has.
 */
export function locateSources(sources, { documentKey, files }) {
  return sources.map((s) => {
    if (!documentKey || s.documentKey || !String(s.uri ?? "").startsWith("doc:")) return s;
    return files.includes(describeSource(s).fileName) ? { ...s, documentKey } : s;
  });
}

// Google Search returns redirect links: the site is in the title, not in the address.
const REDIRECT_HOST = "vertexaisearch.cloud.google.com";

/** What the reference card needs from a saved source: { url, domain, title, isDocument, fileName, page }. */
export function describeSource(source) {
  const uri = String(source.uri ?? "");
  if (uri.startsWith("doc:")) {
    // Research saves only the label: "a.pdf", página 2, linhas 1–7.
    const label = String(source.title ?? "").match(/^"([^"]+)"(?:, página (\d+))?/);
    return {
      url: null,
      isDocument: true,
      fileName: source.fileName ?? label?.[1] ?? source.title ?? "",
      page: source.page ?? (label?.[2] ? Number(label[2]) : null),
    };
  }
  let host = "";
  let url = null;
  try {
    const parsed = new URL(uri);
    if (/^https?:$/.test(parsed.protocol)) url = uri;
    host = parsed.hostname.replace(/^www\./, "");
  } catch {
    // Not an address: the card shows the title, with no link.
  }
  const title = source.title || source.domain || host || uri;
  const domain = source.domain || (host === REDIRECT_HOST ? title : host) || title;
  return { url, isDocument: false, domain, title };
}

/** The letter shown in a source's badge: the first letter of its site, or of its file name for a document. */
export function sourceLetter(source) {
  const info = describeSource(source);
  const site = info.isDocument ? info.fileName : info.domain;
  return String(site ?? "").replace(/^[^\p{L}\p{N}]+/u, "").charAt(0).toUpperCase() || "?";
}

/** A source's passage for the list of sources: one readable text, without table marks or broken lines. */
export function readableExcerpt(excerpt, claim = "") {
  // Table cells become " · " between their words; empty cells and bullet dashes go.
  const cleaned = String(excerpt ?? "")
    .replace(/\|/g, " · ")
    .replace(/(?:[ \t]*·[ \t]*(?:-[ \t]*)?)+(?=[\n·]|$)/g, "")
    .replace(/(?:[ \t]*·[ \t]*)+/g, " · ")
    .replace(/^[ \t]*-[ \t]+/gm, "");
  // One sentence: the one that backs the claim. Its neighbours may come from another column of the page.
  const { quote, snippet } = passageForClaim(cleaned, claim);
  return quote || snippet || cleaned.replace(/\s+/g, " ").trim();
}
