import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// localStorage em memória: modelPrefs lê window.localStorage.
const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
};

const prefs = await import("./modelPrefs.js");

beforeEach(() => store.clear());

test("Gemini is the active provider by default", () => {
  assert.equal(prefs.getActiveProvider(), "gemini");
  assert.equal(prefs.isOpenRouterActive("sk-or-123"), false);
});

test("only the chosen provider is active, and OpenRouter needs a key to be used", () => {
  prefs.setActiveProvider("openrouter");
  assert.equal(prefs.getActiveProvider(), "openrouter");
  assert.equal(prefs.isOpenRouterActive("sk-or-123"), true);
  assert.equal(prefs.isOpenRouterActive(""), false, "sem chave, OpenRouter não liga");

  prefs.setActiveProvider("gemini");
  assert.equal(prefs.isOpenRouterActive("sk-or-123"), false);
});

test("invalid stored value falls back to Gemini", () => {
  store.set("espaco-branco:active-provider", "outro");
  assert.equal(prefs.getActiveProvider(), "gemini");
  prefs.setActiveProvider("xyz");
  assert.equal(prefs.getActiveProvider(), "gemini");
});
