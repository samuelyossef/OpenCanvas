// Pure contracts of the OpenRouter routing interface. No JSX and no browser imports:
// testable in node and reused by OpenRouterRoutingPanel.
import { MAX_FALLBACKS } from "../services/openrouterRouting.js";

// Five functions with their own OpenRouter route. The order is the interface's contract.
export const FUNCTION_TABS = [
  { id: "chat", label: "Chat", catalog: "chat" },
  { id: "canvas", label: "Canvas", catalog: "chat" },
  { id: "image", label: "Imagem", catalog: "image" },
  { id: "speech", label: "Voz", catalog: "speech" },
  { id: "decisions", label: "Decisions", catalog: "decisions" },
];

// Expected output of each route. A dedicated catalog is evidence of the route when the model
// does not declare outputs; an explicit incompatible descriptor excludes the model.
const TAB_OUTPUT = {
  chat: "text",
  canvas: "text",
  image: "image",
  speech: "speech",
  decisions: "decisions",
};

export function eligible(tab, model) {
  if (!model) return false;
  const wanted = TAB_OUTPUT[tab];
  if (!wanted) return false;
  const outputs = (model.outputModalities || []).map((name) => String(name).toLowerCase());
  if (!outputs.length) return true;
  return outputs.includes(wanted);
}

/** Adds a fallback without duplicates, without the primary, and respecting the maximum of three. */
export function addFallback(fallbacks, modelId, primaryModel) {
  const list = Array.isArray(fallbacks) ? fallbacks : [];
  if (!modelId || modelId === primaryModel || list.includes(modelId)) return [...list];
  if (list.length >= MAX_FALLBACKS) return [...list];
  return [...list, modelId];
}

/** Reorders fallbacks preserving the persisted list; out-of-bounds moves keep the same order. */
export function moveFallback(fallbacks, index, dir) {
  const list = [...(Array.isArray(fallbacks) ? fallbacks : [])];
  const target = index + dir;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list;
  [list[index], list[target]] = [list[target], list[index]];
  return list;
}

/** The "none" partition (sort across all models) only makes sense in Chat/Canvas with fallbacks. */
export function partitionAllowed({ tab, sort, fallbackCount = 0 }) {
  const isChatLike = tab === "chat" || tab === "canvas";
  return Boolean(isChatLike && sort && fallbackCount > 0);
}

/** Loading timestamp, derived from the in-memory metadata (never from localStorage). */
export function loadedAtText(list) {
  const loadedAt = list?.loadedAt;
  if (!loadedAt) return "";
  const date = new Date(loadedAt);
  if (Number.isNaN(date.getTime())) return "";
  return `Catálogo atualizado às ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

/**
 * Voices and formats announced by the catalog's normalized descriptor (speech.voiceValues /
 * speech.responseFormatValues). Without a descriptor, empty lists — never fixed lists.
 */
export function speechOptions(model) {
  const voiceValues = model?.speech?.voiceValues;
  const formatValues = model?.speech?.responseFormatValues;
  return {
    voices: Array.isArray(voiceValues) ? voiceValues : [],
    formats: Array.isArray(formatValues) ? formatValues : [],
  };
}

/** Only applies the response of the most recent request (a tab/credential swap is not overwritten). */
export function shouldApply(requestId, latestRequestId) {
  return requestId === latestRequestId;
}

/**
 * Saved IDs (primary and fallbacks) missing from the loaded catalog — marked unavailable and kept
 * visible, never deleted. An empty (not loaded) catalog marks nothing: unknown is not missing.
 */
export function missingModelIds(list, ids) {
  const models = Array.isArray(list) ? list : [];
  if (!models.length) return [];
  const known = new Set(models.map((m) => m?.id).filter(Boolean));
  return (Array.isArray(ids) ? ids : []).filter((id) => id && !known.has(id));
}
