// Gemini API key entered by the user (BYOK).
// Stored only in the user's browser localStorage. Never goes into the code or the build.
const API_KEY_STORAGE = "espaco-branco:gemini-api-key";

export function getGeminiApiKey() {
  try {
    return window.localStorage.getItem(API_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

export function setGeminiApiKey(value) {
  try {
    const clean = String(value || "").trim();
    if (clean) window.localStorage.setItem(API_KEY_STORAGE, clean);
    else window.localStorage.removeItem(API_KEY_STORAGE);
  } catch {
    /* armazenamento indisponível (modo privado, por exemplo) */
  }
}

/** Headers for Gemini API calls. Uses a header, not ?key= in the URL, so the key does not appear in logs. */
export function geminiHeaders() {
  const key = getGeminiApiKey();
  if (!key) {
    throw new Error("Cadastre sua chave da API Gemini em Configurações para usar o espaço.branco.");
  }
  return { "Content-Type": "application/json", "x-goog-api-key": key };
}

// OpenRouter: with a saved key, chat and Canvas switch to this provider.
const OR_KEY_STORAGE = "espaco-branco:openrouter-api-key";
const OR_MODEL_STORAGE = "espaco-branco:openrouter-model";
export const OPENROUTER_DEFAULT_MODEL = "openrouter/auto";

function read(name) {
  try {
    return window.localStorage.getItem(name) || "";
  } catch {
    return "";
  }
}

function write(name, value) {
  try {
    const clean = String(value || "").trim();
    if (clean) window.localStorage.setItem(name, clean);
    else window.localStorage.removeItem(name);
  } catch {
    /* armazenamento indisponível */
  }
}

export const getOpenRouterApiKey = () => read(OR_KEY_STORAGE);
export const setOpenRouterApiKey = (value) => write(OR_KEY_STORAGE, value);
export const getOpenRouterModel = () => read(OR_MODEL_STORAGE) || OPENROUTER_DEFAULT_MODEL;
export const setOpenRouterModel = (value) => write(OR_MODEL_STORAGE, value);
