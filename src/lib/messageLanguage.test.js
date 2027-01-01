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

test("placeholder and undetectable messages are skipped, not taken as English", () => {
  const messages = [
    { role: "user", text: "Qual é o total?" },
    { role: "assistant", text: "O total é R$ 15.000." },
    { role: "user", text: "Atualizar documento" },
    { role: "user", text: "ok" },
  ];
  assert.equal(languageForReply("", messages), "pt");
});

test("the newest message of the person decides over older ones", () => {
  const messages = [
    { role: "user", text: "Qual é o total?" },
    { role: "user", text: "What is the total?" },
  ];
  assert.equal(languageForReply("", messages), "en");
});

test("messages from two lists are read in order, the Canvas list last", () => {
  const chat = [{ role: "user", text: "¿Puedes decirme qué dice la tabla?" }];
  const canvas = [{ role: "assistant", text: "La tabla muestra el total." }];
  assert.equal(languageForReply("", chat, canvas), "es");
});

test("a newer message in the other list decides, by timestamp", () => {
  const chat = [{ role: "user", text: "¿Puedes decirme qué dice la tabla?", timestamp: 200 }];
  const canvas = [{ role: "user", text: "What is the total?", timestamp: 100 }];
  assert.equal(languageForReply("", chat, canvas), "es");
  assert.equal(languageForReply("", canvas, chat), "es");
});

test("pedidos curtos de edição em inglês e espanhol dizem o idioma", () => {
  assert.equal(detectMessageLanguage("Improve it."), "en");
  assert.equal(detectMessageLanguage("Mejora esto."), "es");
});
