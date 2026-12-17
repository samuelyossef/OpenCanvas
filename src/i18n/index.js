// Interface language: English by default, with Portuguese and Spanish selectable.
// The choice is stored only in this browser's localStorage under its own key.
import en from "./en.js";
import pt from "./pt.js";
import es from "./es.js";

export const LANGUAGE_STORAGE = "espaco_branco_lang_v1";
export const DEFAULT_LANGUAGE = "en";
export const LANGUAGES = { en: "English", pt: "Português", es: "Español" };

const DICTIONARIES = { en, pt, es };
const listeners = new Set();

export function normalizeLanguage(value) {
  return Object.prototype.hasOwnProperty.call(DICTIONARIES, value) ? value : DEFAULT_LANGUAGE;
}

export function getLanguage() {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE));
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function setLanguage(value) {
  const next = normalizeLanguage(value);
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE, next);
  } catch {
    /* storage unavailable (private mode): applies to this session only */
  }
  listeners.forEach((fn) => fn(next));
  return next;
}

/** Subscribes to language changes. Returns the function that unsubscribes. */
export function subscribeLanguage(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Translates a key. Falls back to English, then to the key itself.
 * `vars` replaces {name} placeholders, e.g. t("chat.count", { n: 3 }).
 */
export function t(key, vars = {}, lang = getLanguage()) {
  const table = DICTIONARIES[lang] || DICTIONARIES[DEFAULT_LANGUAGE];
  const text = table[key] ?? en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

/** Instruction for the model: which language to reply in, following the interface language. */
export function languageDirective(lang = getLanguage()) {
  const directives = {
    en: "Always reply in English.",
    pt: "Responda sempre em português.",
    es: "Responde siempre en español.",
  };
  return directives[normalizeLanguage(lang)];
}

/** Appends the language directive as a final system part. */
export function withLanguage(parts = [], lang = getLanguage()) {
  return [...parts, { text: languageDirective(lang) }];
}
