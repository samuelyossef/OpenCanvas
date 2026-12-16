// Preferências de modelos e roteamento, salvas no localStorage do navegador.
const KEYS = {
  defaultChatModel: "espaco-branco:default-chat-model",
  defaultImageModel: "espaco-branco:default-image-model",
  decisionsEnabled: "espaco-branco:decisions-enabled",
  activeProvider: "espaco-branco:active-provider",
};

function read(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* armazenamento indisponível */
  }
}

export function getDefaultChatModel() {
  return read(KEYS.defaultChatModel, "Auto");
}
export function setDefaultChatModel(id) {
  write(KEYS.defaultChatModel, id);
}

export function getDefaultImageModel() {
  return read(KEYS.defaultImageModel, "gemini-nano-banana-3");
}
export function setDefaultImageModel(id) {
  write(KEYS.defaultImageModel, id);
}

export function isDecisionsEnabled() {
  return read(KEYS.decisionsEnabled, "true") !== "false";
}
export function setDecisionsEnabled(on) {
  write(KEYS.decisionsEnabled, on ? "true" : "false");
}

/** Provedor ativo: só um por vez. Gemini é o padrão. */
export const PROVIDERS = ["gemini", "openrouter"];
export function getActiveProvider() {
  const v = read(KEYS.activeProvider, "gemini");
  return PROVIDERS.includes(v) ? v : "gemini";
}
export function setActiveProvider(id) {
  write(KEYS.activeProvider, PROVIDERS.includes(id) ? id : "gemini");
}

/** OpenRouter applies only when it is the active provider and a key is saved. */
export function isOpenRouterActive(hasKey) {
  return getActiveProvider() === "openrouter" && Boolean(hasKey);
}
