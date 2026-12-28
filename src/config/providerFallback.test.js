import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Browser stand-ins so the config modules run under node --test.
const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
};
globalThis.CustomEvent = class {
  constructor(type) {
    this.type = type;
  }
};

const { getActiveProvider, PROVIDERS } = await import("./modelPrefs.js");
const { removeLegacyNvidiaStorage } = await import("./apiKey.js");

beforeEach(() => store.clear());

test("a browser that had NVIDIA selected falls back to Gemini", () => {
  store.set("espaco-branco:active-provider", "nvidia");
  assert.equal(getActiveProvider(), "gemini");
});

test("the provider list no longer offers NVIDIA", () => {
  assert.deepEqual(PROVIDERS, ["gemini", "openrouter"]);
});

test("the old NVIDIA key and model are removed from the browser", () => {
  store.set("espaco-branco:nvidia-api-key", "nvapi-test");
  store.set("espaco-branco:nvidia-model", "some/model");
  store.set("espaco-branco:openrouter-api-key", "sk-or-keep");
  removeLegacyNvidiaStorage();
  assert.equal(store.has("espaco-branco:nvidia-api-key"), false);
  assert.equal(store.has("espaco-branco:nvidia-model"), false);
  assert.equal(store.get("espaco-branco:openrouter-api-key"), "sk-or-keep");
});
