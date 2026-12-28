import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Minimal browser stand-ins so the config modules run under node --test.
const store = new Map();
const listeners = [];
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
  addEventListener: (type, fn) => listeners.push([type, fn]),
  removeEventListener: () => {},
  dispatchEvent: (ev) => {
    for (const [type, fn] of listeners) if (type === ev.type) fn(ev);
    return true;
  },
};
globalThis.CustomEvent = class {
  constructor(type) {
    this.type = type;
  }
};

const { setNvidiaModel, setNvidiaApiKey, getNvidiaModel } = await import("./apiKey.js");
const { subscribeModelPrefs } = await import("./modelPrefs.js");

beforeEach(() => {
  store.clear();
  listeners.length = 0;
});

test("saving the NVIDIA model notifies open composers", () => {
  let calls = 0;
  subscribeModelPrefs(() => calls++);
  setNvidiaModel("nvidia/some-model");
  assert.equal(getNvidiaModel(), "nvidia/some-model");
  assert.equal(calls, 1);
});

test("saving the NVIDIA key notifies open composers", () => {
  let calls = 0;
  subscribeModelPrefs(() => calls++);
  setNvidiaApiKey("nvapi-test");
  assert.equal(calls, 1);
});
