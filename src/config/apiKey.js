import { t } from "../i18n/index.js";
import { notifyModelPrefsChanged } from "./modelPrefs.js";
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
    throw new Error(t("key.addGeminiFirst"));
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

// NVIDIA: the user's own key and the chosen model, kept only in this browser. Sent to /api/nvidia
// (a thin proxy, because NVIDIA does not allow direct browser calls) in a header on each request.
const NV_KEY_STORAGE = "espaco-branco:nvidia-api-key";
const NV_MODEL_STORAGE = "espaco-branco:nvidia-model";
export const getNvidiaApiKey = () => read(NV_KEY_STORAGE);
// Saving the key or the model tells open composers (chat and Canvas) so they show the new choice
// without a reload. Without this, a model picked in Settings stayed stale in the composer.
export const setNvidiaApiKey = (value) => {
  write(NV_KEY_STORAGE, value);
  notifyModelPrefsChanged();
};
export const getNvidiaModel = () => read(NV_MODEL_STORAGE);
export const setNvidiaModel = (value) => {
  write(NV_MODEL_STORAGE, value);
  notifyModelPrefsChanged();
};

// Composio: the user's own project key, kept only in this browser and sent to /api/composio
// (a thin proxy on this deployment) in a header on each request. Never in the code or the build.
const COMPOSIO_KEY_STORAGE = "espaco-branco:composio-api-key";
const COMPOSIO_USER_STORAGE = "espaco-branco:composio-user-id";

export const getComposioApiKey = () => read(COMPOSIO_KEY_STORAGE);
export const setComposioApiKey = (value) => write(COMPOSIO_KEY_STORAGE, value);

/** Stable id for this browser. Each person brings their own Composio key, so this is their own tenant. */
export function getComposioUserId() {
  const existing = read(COMPOSIO_USER_STORAGE);
  if (existing) return existing;
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  const id = `ob_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
  write(COMPOSIO_USER_STORAGE, id);
  return id;
}
