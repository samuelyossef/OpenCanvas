import test from "node:test";
import assert from "node:assert/strict";
import { needsRouting, selectGeminiTextModel } from "./utils.js";

test("no modo Auto, a complexidade do Decisions vale a partir de 0,75 de confiança", () => {
  const label = (complexityConfidence) =>
    selectGeminiTextModel("Auto", "oi", false, false, false, false, { complexityScore: 2, complexityConfidence }).resolvedLabel;
  assert.doesNotMatch(label(0.74), /Decisions/);
  assert.match(label(0.75), /Decisions/);
});

test("pedidos em português, inglês e espanhol passam pelo roteamento", () => {
  for (const text of [
    "Escreva um relatório sobre as vendas", "Write a report about our sales", "Translate this into French",
    "Escribe un informe de ventas", "Monte um orçamento para a reforma", "Faça uma apresentação sobre energia",
    "Qual é a capital da Austrália?", "oi, gere uma imagem de um farol", "agora em tabela",
  ]) assert.equal(needsRouting(text), true, text);
});

test("saudação, agradecimento e resposta curta não gastam uma chamada", () => {
  for (const text of [
    "", "   ", "Oi", "Olá, tudo bem?", "Bom dia!", "Muito obrigado 🙏", "ok, valeu", "sim", "não", "👍",
    "Hi there", "Thanks a lot!", "ok, got it", "Hola, ¿qué tal?", "Muchas gracias.", "vale, perfecto",
  ]) assert.equal(needsRouting(text), false, text);
});

test("um anexo passa pelo roteamento mesmo sem texto", () => {
  assert.equal(needsRouting("", [{ name: "a.pdf" }]), true);
});

test("a conferência das citações continua na mensagem depois de recarregar", async () => {
  const { sanitizeChatsForStorage } = await import("./utils.js");
  const citationChecks = [{ claim: "prazo30dias", sources: [1], state: "confirmed" }];
  const [chat] = sanitizeChatsForStorage([{ messages: [{ id: "m", role: "assistant", text: "x", citationChecks }] }]);
  assert.deepEqual(chat.messages[0].citationChecks, citationChecks);
});
