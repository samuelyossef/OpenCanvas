import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveImagePrompt } from "./imagePrompt.js";

test("keeps a typed prompt as it is, without surrounding spaces", () => {
  assert.equal(resolveImagePrompt("  troque o fundo  ", true), "troque o fundo");
});

test("an empty prompt with an input image gets the edit default", () => {
  assert.match(resolveImagePrompt("", true), /versão melhorada desta imagem/);
  assert.match(resolveImagePrompt("   ", true), /versão melhorada desta imagem/);
});

test("an empty prompt without input images gets the generation default", () => {
  assert.match(resolveImagePrompt(undefined, false), /minimalista/);
  assert.ok(resolveImagePrompt(null, false).length > 0);
});
