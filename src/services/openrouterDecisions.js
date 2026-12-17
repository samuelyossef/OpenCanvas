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
      if (block.type === "audio") {
        const format = String(mime_type).split("/")[1]?.replace("mpeg", "mp3").replace("x-", "") || "";
        return { type: "input_audio", input_audio: { data, format } };
      }
      if (block.type === "video") return { type: "video_url", video_url: { url } };
      return null;
    })
    .filter((part) => part !== null && part !== "");
  return parts.length === 1 && typeof parts[0] === "string" ? parts[0] : parts;
}

/**
 * Input modalities required by the OpenRouter `state`. Plain text requires nothing;
 * each part type maps to the modality the model must declare in the catalog.
 */
export function stateRequirements(state) {
  const parts = Array.isArray(state) ? state : [];
  const requirements = { image: false, document: false, audio: false, video: false };
  for (const part of parts) {
    if (!part || typeof part !== "object") continue;
    if (part.type === "image_url") requirements.image = true;
    else if (part.type === "file") requirements.document = true;
    else if (part.type === "input_audio") requirements.audio = true;
    else if (part.type === "video_url") requirements.video = true;
  }
  return requirements;
}

/** Does the model cover every required modality? `document` accepts document/file/pdf. */
export function modelSupportsState(model, requirements) {
  if (!model) return false;
  const inputs = new Set((model.inputModalities || []).map((name) => String(name).toLowerCase()));
  if (requirements.image && !inputs.has("image")) return false;
  if (requirements.document && !["document", "file", "pdf"].some((name) => inputs.has(name))) return false;
  if (requirements.audio && !inputs.has("audio")) return false;
  if (requirements.video && !inputs.has("video")) return false;
  return true;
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
