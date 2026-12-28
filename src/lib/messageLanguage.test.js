import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMessageLanguage, languageForReply } from "./messageLanguage.js";

test("detects Portuguese, Spanish and English messages", () => {
  assert.equal(detectMessageLanguage("Qual é o valor total? Você pode ver na tabela também."), "pt");
  assert.equal(detectMessageLanguage("¿Puedes decirme el total de la tabla?"), "es");
  assert.equal(detectMessageLanguage("What is the total, and how can I see it in the table?"), "en");
});

test("returns null when the text does not say", () => {
  assert.equal(detectMessageLanguage(""), null);
  assert.equal(detectMessageLanguage("1234 5678"), null);
});

test("a file with no message is answered in the language of the chat", () => {
  const messages = [
    { role: "user", text: "Qual é o total do documento?" },
    { role: "assistant", text: "O total é R$ 15.000." },
  ];
  assert.equal(languageForReply("", messages), "pt");
  assert.equal(languageForReply("", []), null);
});
