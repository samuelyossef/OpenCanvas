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

const CHANGE_EVENT = "espaco-branco:model-prefs-change";

/** Avisa as telas abertas (composers, painéis) que uma escolha de modelo ou provedor mudou. */
export function notifyModelPrefsChanged() {
  try {
    if (typeof window?.dispatchEvent === "function" && typeof CustomEvent === "function") {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
    }
  } catch {
    /* ambiente sem eventos */
  }
}

/** Assina as mudanças de preferências. Devolve a função que cancela a assinatura. */
export function subscribeModelPrefs(listener) {
  if (typeof window?.addEventListener !== "function") return () => {};
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

function write(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* armazenamento indisponível */
  }
  notifyModelPrefsChanged();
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
export const PROVIDERS = ["gemini", "openrouter", "nvidia"];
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

/** NVIDIA applies only when it is the active provider, a key is saved and a model is chosen. */
export function isNvidiaActive(hasKey, model) {
  return getActiveProvider() === "nvidia" && Boolean(hasKey) && Boolean(model);
}
