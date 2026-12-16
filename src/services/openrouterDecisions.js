// Pure helpers for the OpenRouter Decisions API. No browser imports: they run in Node.
import { MAX_FALLBACKS } from "./openrouterRouting.js";

/**
 * Converts the blocks built for the Gemini Decisions API (`input`) into OpenRouter `state`.
 * A single text block becomes a string; text with attachments becomes a list of parts.
 */
export function toDecisionsState(inputBlocks) {
  const blocks = Array.isArray(inputBlocks) ? inputBlocks : [];
  const parts = blocks
    .map((block) => {
      if (block?.type === "text") return String(block.text || "");
      const { mime_type = "", data = "" } = block?.inline_data || {};
      if (!mime_type || !data) return null;
      const url = `data:${mime_type};base64,${data}`;
      if (block.type === "image") return { type: "image_url", image_url: { url } };
      if (block.type === "document") return { type: "file", file: { filename: "anexo.pdf", file_data: url } };
      return null;
    })
    .filter((part) => part !== null && part !== "");
  return parts.length === 1 && typeof parts[0] === "string" ? parts[0] : parts;
}

/**
 * Perguntas no formato do Gemini usam `true_description`/`false_description`; a Decisions API do
 * OpenRouter espera `true`/`false` nas mesmas perguntas do tipo noul.
 */
export function toDecisionsQuestions(questions) {
  return Object.fromEntries(
    Object.entries(questions || {}).map(([key, question]) => {
      if (question?.type !== "noul" || !question.criteria) return [key, question];
      const { true_description, false_description, ...rest } = question.criteria;
      return [
        key,
        {
          ...question,
          criteria: {
            ...rest,
            ...(true_description ? { true: true_description } : {}),
            ...(false_description ? { false: false_description } : {}),
          },
        },
      ];
    })
  );
}

/** Models in attempt order: primary first, then fallbacks, no repeats, at most 1 + MAX_FALLBACKS. */
export function decisionCandidates(model, fallbacks = []) {
  return [...new Set([model, ...fallbacks].filter(Boolean))].slice(0, 1 + MAX_FALLBACKS);
}

// HTTP statuses that allow trying the next model (rate limits, conflicts, and server errors).
const RETRYABLE_STATUS = new Set([400, 402, 403, 404, 408, 409, 413, 422, 429]);

export function isRetryableDecisionStatus(status) {
  if (!Number.isFinite(status)) return false;
  return RETRYABLE_STATUS.has(status) || (status >= 500 && status < 600);
}
