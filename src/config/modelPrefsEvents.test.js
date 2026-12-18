import { test } from "node:test";
import assert from "node:assert/strict";

// Ambiente com localStorage e eventos em memória (cada arquivo de teste roda em seu próprio processo).
const store = new Map();
const target = new EventTarget();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
  addEventListener: (t, l) => target.addEventListener(t, l),
  removeEventListener: (t, l) => target.removeEventListener(t, l),
  dispatchEvent: (e) => target.dispatchEvent(e),
};

const prefs = await import("./modelPrefs.js");

test("changing the default chat model notifies subscribed composers", () => {
  let calls = 0;
  const off = prefs.subscribeModelPrefs(() => calls++);
  prefs.setDefaultChatModel("Deep");
  prefs.setActiveProvider("openrouter");
  assert.equal(calls, 2);
  assert.equal(prefs.getDefaultChatModel(), "Deep");
  off();
  prefs.setDefaultImageModel("gemini-3.1-flash-image");
  assert.equal(calls, 2, "depois de cancelar, não recebe mais avisos");
});
