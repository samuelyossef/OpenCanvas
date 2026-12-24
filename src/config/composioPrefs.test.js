import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
};

const { getAppsChatEnabled, setAppsChatEnabled } = await import("./composioPrefs.js");

beforeEach(() => store.clear());

test("Gmail in chat is off by default (opt-in)", () => {
  assert.equal(getAppsChatEnabled(), false);
});

test("turning it on and off is remembered in this browser", () => {
  setAppsChatEnabled(true);
  assert.equal(getAppsChatEnabled(), true);
  setAppsChatEnabled(false);
  assert.equal(getAppsChatEnabled(), false);
  assert.equal(store.size, 0);
});
