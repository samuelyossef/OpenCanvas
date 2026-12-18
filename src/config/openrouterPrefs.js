// Preferências do OpenRouter por função (Chat, Canvas, Imagem, Voz, Decisions) e roteamento global.
// Ficam só no localStorage do navegador. Chaves nunca entram aqui.
import { getOpenRouterModel } from "./apiKey.js";
import { notifyModelPrefsChanged } from "./modelPrefs.js";
import { DEFAULT_ROUTING, normalizeSlugs, MAX_FALLBACKS } from "../services/openrouterRouting.js";

export { DEFAULT_ROUTING, normalizeSlugs };

const PREFS_KEY = "espaco-branco:openrouter-prefs";

export const OPENROUTER_FUNCTIONS = ["chat", "canvas", "image", "speech", "decisions"];

export const DEFAULT_FUNCTION_PREFS = {
  chat: { model: "", fallbacks: [] },
  canvas: { model: "", fallbacks: [] },
  image: { model: "", fallbacks: [] },
  speech: { model: "", fallbacks: [], voice: "", responseFormat: "" },
  decisions: { model: "", fallbacks: [] },
};

function asPlainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function asString(value) {
  return typeof value === "string" ? value : "";
}

/** Sanitizes fallbacks: non-empty, unique strings, without the primary, at most MAX_FALLBACKS. */
function cleanFallbacks(list, model) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const clean = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!id || id === model || seen.has(id)) continue;
    seen.add(id);
    clean.push(id);
    if (clean.length >= MAX_FALLBACKS) break;
  }
  return clean;
}

function readRaw() {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Valid JSON with an unexpected shape becomes safe defaults.
    return asPlainObject(parsed);
  } catch {
    return null;
  }
}

function writeRaw(value) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(value));
  } catch {
    /* armazenamento indisponível */
  }
}

/**
 * Reads the saved preferences. Migrates the old preference (openrouter/auto) to the
 * primary Chat and Canvas model, without requiring new setup.
 */
export function getOpenRouterPrefs() {
  const saved = readRaw() || {};
  const savedFunctions = asPlainObject(saved.functions);
  // Migration: the old single model becomes the primary for Chat and Canvas, if there is no new choice yet.
  const legacy = getOpenRouterModel();
  const functions = {};
  for (const name of OPENROUTER_FUNCTIONS) {
    const savedFn = asPlainObject(savedFunctions[name]);
    const { model: savedModel, fallbacks: savedFallbacks, ...rest } = savedFn;
    let model = asString(savedModel);
    if (!model && (name === "chat" || name === "canvas")) {
      model = legacy || "openrouter/auto";
    }
    functions[name] = {
      ...DEFAULT_FUNCTION_PREFS[name],
      ...rest,
      model,
      fallbacks: cleanFallbacks(savedFallbacks, model),
    };
  }
  const savedRouting = asPlainObject(saved.routing);
  const routing = {
    ...DEFAULT_ROUTING,
    ...savedRouting,
    maxPrice: { ...DEFAULT_ROUTING.maxPrice, ...asPlainObject(savedRouting.maxPrice) },
  };
  routing.only = normalizeSlugs(routing.only);
  routing.ignore = normalizeSlugs(routing.ignore);
  routing.order = normalizeSlugs(routing.order);
  // order takes precedence over sort; we never return both together.
  if (routing.order.length) routing.sort = null;
  return { functions, routing };
}

function save(patch) {
  const current = getOpenRouterPrefs();
  const next = {
    functions: { ...current.functions, ...(patch.functions || {}) },
    routing: { ...current.routing, ...(patch.routing || {}) },
  };
  writeRaw(next);
  notifyModelPrefsChanged();
  return next;
}

export function getFunctionPrefs(name) {
  return getOpenRouterPrefs().functions[name];
}

/** Sets the primary model and fallbacks for a function. Fallbacks are unique, at most 3, and never repeat the primary. */
export function setFunctionPrefs(name, { model, fallbacks, ...extra } = {}) {
  const current = getFunctionPrefs(name);
  const nextModel = model ?? current.model;
  const nextFallbacks = cleanFallbacks(fallbacks ?? current.fallbacks, nextModel);
  return save({ functions: { [name]: { ...current, ...extra, model: nextModel, fallbacks: nextFallbacks } } }).functions[name];
}

export function setRouting(patch) {
  const current = getOpenRouterPrefs().routing;
  const next = { ...current, ...patch };
  next.only = normalizeSlugs(next.only);
  next.ignore = normalizeSlugs(next.ignore);
  next.order = normalizeSlugs(next.order);
  // order takes precedence over sort in OpenRouter; we never send both together.
  if (next.order.length) next.sort = null;
  return save({ routing: next }).routing;
}

/** Restaura só o roteamento automático. Modelos e chaves permanecem. */
export function resetRouting() {
  return save({ routing: { ...DEFAULT_ROUTING } }).routing;
}
