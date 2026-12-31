import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const saved = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => saved.get(k) ?? null,
    setItem: (k, v) => saved.set(k, String(v)),
    removeItem: (k) => saved.delete(k),
  },
};
const { geminiHeaders, getGeminiApiKey, isOpenRouterKey, setGeminiApiKey } = await import("./apiKey.js");

beforeEach(() => saved.clear());

test("an OpenRouter key saved in the Gemini field is never sent to Google", () => {
  setGeminiApiKey("sk-or-v1-test");
  assert.equal(getGeminiApiKey(), "");
  assert.throws(() => geminiHeaders());
});

test("a Gemini key is used as saved", () => {
  setGeminiApiKey(" AIza-test ");
  assert.equal(geminiHeaders()["x-goog-api-key"], "AIza-test");
  assert.equal(isOpenRouterKey("AIza-test"), false);
});
