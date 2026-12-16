// Preferências do OpenRouter por função (Chat, Canvas, Imagem, Voz, Decisions) e roteamento global.
// Ficam só no localStorage do navegador. Chaves nunca entram aqui.
import { getOpenRouterModel } from "./apiKey";
import { DEFAULT_ROUTING, normalizeSlugs } from "../services/openrouterRouting.js";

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

function readRaw() {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : null;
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
  const functions = {};
  for (const name of OPENROUTER_FUNCTIONS) {
    functions[name] = { ...DEFAULT_FUNCTION_PREFS[name], ...(saved.functions?.[name] || {}) };
  }
  // Migração: o modelo único antigo vira o principal de Chat e Canvas, se ainda não houver escolha nova.
  const legacy = getOpenRouterModel();
  for (const name of ["chat", "canvas"]) {
    if (!functions[name].model) functions[name].model = legacy || "openrouter/auto";
  }
  return {
    functions,
    routing: { ...DEFAULT_ROUTING, ...(saved.routing || {}), maxPrice: { ...DEFAULT_ROUTING.maxPrice, ...(saved.routing?.maxPrice || {}) } },
  };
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

/** Define modelo principal e fallbacks de uma função. Fallbacks são únicos e nunca repetem o principal. */
export function setFunctionPrefs(name, { model, fallbacks, ...extra }) {
  const current = getFunctionPrefs(name);
  const nextModel = model ?? current.model;
  const nextFallbacks = [...new Set((fallbacks ?? current.fallbacks).filter((id) => id && id !== nextModel))];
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
