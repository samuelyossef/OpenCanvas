// Preferências do OpenRouter por função (Chat, Canvas, Imagem, Voz, Decisions) e roteamento global.
// Ficam só no localStorage do navegador. Chaves nunca entram aqui.
import { getOpenRouterModel } from "./apiKey.js";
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

/** Saneia fallbacks: strings não vazias, únicas, sem o principal, no máximo MAX_FALLBACKS. */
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
    // JSON válido mas com forma inesperada vira preferências seguras.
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
 * Lê as preferências salvas. Migra a preferência antiga (openrouter/auto) para o modelo
 * principal de Chat e Canvas, sem exigir nova configuração.
 */
export function getOpenRouterPrefs() {
  const saved = readRaw() || {};
  const savedFunctions = asPlainObject(saved.functions);
  // Migração: o modelo único antigo vira o principal de Chat e Canvas, se ainda não houver escolha nova.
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
  // order tem precedência sobre sort; não devolvemos os dois juntos.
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
  return next;
}

export function getFunctionPrefs(name) {
  return getOpenRouterPrefs().functions[name];
}

/** Define modelo principal e fallbacks de uma função. Fallbacks são únicos, no máximo 3, e nunca repetem o principal. */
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
  // order tem precedência sobre sort no OpenRouter; não enviamos os dois juntos.
  if (next.order.length) next.sort = null;
  return save({ routing: next }).routing;
}

/** Restaura só o roteamento automático. Modelos e chaves permanecem. */
export function resetRouting() {
  return save({ routing: { ...DEFAULT_ROUTING } }).routing;
}
