import { test } from "node:test";
import assert from "node:assert/strict";
import { languageDirective, withLanguage } from "./index.js";

test("a instrução de idioma segue a mensagem do usuário, não o idioma da interface", () => {
  const directive = languageDirective();
  assert.match(directive, /same language as the user's latest message/);
  assert.doesNotMatch(directive, /Always reply in English|Responda sempre em português/);
  assert.equal(withLanguage([{ text: "base" }]).at(-1).text, directive);
});
