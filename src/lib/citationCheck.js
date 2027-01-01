// Does the cited source back the sentence? This file builds the (sentence, passage) pairs of an answer and reads
// the result back for each citation on screen. Pure: the request is in services/citationChecking.js.
import { claimBefore, overlap, splitCitations, withDocumentCitations } from "./citationView.js";

/** Longest text of one source, and of the sources of one sentence together, that is sent to be judged. */
export const EVIDENCE_MAX_CHARS = 4000;
const GROUP_MAX_CHARS = 3 * EVIDENCE_MAX_CHARS;
/** A shorter piece of a sentence does not identify it (see citationState). */
const MIN_SUFFIX_KEY = 8;

/** A sentence as it is compared: letters and numbers only, so list marks, pipes and accents do not matter. */
export const claimKey = (claim) =>
  String(claim ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * The text of a source. A document source keeps only the start of one chunk, so the chunks of its page that
 * were read come first, the closest to the claim first. `passages` are [{ fileName, page, text }].
 */
function evidenceOf(source, claim, passages) {
  const own = source.fileName
    ? passages.filter((p) => p.fileName === source.fileName && (source.page == null || p.page === source.page))
    : [];
  if (!own.length) return String(source.excerpt ?? "").trim().slice(0, EVIDENCE_MAX_CHARS);
  return own
    .map((p) => ({ text: p.text, score: overlap(claim, p.text) }))
    .sort((a, b) => b.score - a.score)
    .map((p) => p.text)
    .join("\n")
    .slice(0, EVIDENCE_MAX_CHARS);
}

/**
 * One entry per cited sentence: { claim, key, sources: [index], passage, complete }. Sources cited by the same
 * sentence are judged together. `passage` is null when none of them has text; `complete` is false when one
 * of them has none, or had to be cut to fit with the others, because what was left out may back the sentence.
 */
export function citationGroups(text, sources = [], passages = []) {
  const cited = withDocumentCitations(text, sources);
  const groups = new Map();
  for (const part of splitCitations(text, cited)) {
    if (!part.source) continue;
    const claim = claimBefore(text, part.start);
    const key = claimKey(claim);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { claim, key, found: new Map() });
    groups.get(key).found.set(part.source.index, part.source);
  }
  return [...groups.values()].map(({ claim, key, found }) => {
    const evidence = [...found.values()].map((source) => evidenceOf(source, claim, passages));
    const read = evidence.filter(Boolean);
    // Each source keeps its own part, so a long one never pushes the next out.
    const share = Math.min(EVIDENCE_MAX_CHARS, Math.floor(GROUP_MAX_CHARS / (read.length || 1)));
    return {
      claim,
      key,
      sources: [...found.keys()],
      passage: read.length ? read.map((part) => part.slice(0, share)).join("\n") : null,
      complete: read.length === evidence.length && read.every((part) => part.length <= share),
    };
  });
}

/**
 * "confirmed", "notFound" or "unchecked" for the citation `index` after `claim`. `checks` are
 * [{ claim: key, sources, state }]. The screen sees one block or table cell, so its sentence may be only the
 * end of the one that was judged.
 */
export function citationState(checks, index, claim) {
  const key = claimKey(claim);
  if (!key) return "unchecked";
  const own = checks.filter((c) => c.sources.includes(index));
  let near = own.filter((c) => c.claim === key);
  if (!near.length && key.length >= MIN_SUFFIX_KEY) near = own.filter((c) => c.claim.endsWith(key));
  const states = new Set(near.map((c) => c.state));
  return states.size === 1 ? [...states][0] : "unchecked";
}
