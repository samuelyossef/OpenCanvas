import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};

const { setActiveProvider, isNvidiaActive } = await import("./modelPrefs.js");

beforeEach(() => store.clear());

test("NVIDIA needs to be the active provider, a key and a chosen model", () => {
  setActiveProvider("nvidia");
  assert.equal(isNvidiaActive("nvapi-x", "nvidia/m"), true);
  assert.equal(isNvidiaActive("nvapi-x", ""), false);
  assert.equal(isNvidiaActive("", "nvidia/m"), false);
});

test("NVIDIA stays off while another provider is active", () => {
  setActiveProvider("gemini");
  assert.equal(isNvidiaActive("nvapi-x", "nvidia/m"), false);
});
