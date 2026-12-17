import { test } from "node:test";
import assert from "node:assert/strict";
import { getOcrEnabled, setOcrEnabled } from "./ocrPrefs.js";

test("OCR vem ligado por padrão e a escolha é lembrada", () => {
  const store = new Map();
  globalThis.window = {
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
  };
  try {
    assert.equal(getOcrEnabled(), true);
    setOcrEnabled(false);
    assert.equal(getOcrEnabled(), false);
    setOcrEnabled(true);
    assert.equal(getOcrEnabled(), true);
  } finally {
    delete globalThis.window;
  }
});
