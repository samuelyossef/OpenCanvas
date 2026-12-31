import test from "node:test";
import assert from "node:assert/strict";

import { chatMessagesForCanvas, mergeChatIntoCanvas } from "./canvasHandoff.js";

const chat = [
  { id: "msg-u-1", role: "user", text: "Resuma o contrato", timestamp: 1 },
  { id: "msg-a-1", role: "assistant", text: "O contrato trata de prazos.", timestamp: 2 },
  { id: "msg-u-2", role: "user", text: "   " },
  { id: "msg-x", role: "system", text: "ignorar" },
  { id: "msg-a-2", role: "assistant", text: "Prazo de 30 dias.", timestamp: 3 },
];

test("leva só mensagens de texto de usuário e assistente, com id de origem", () => {
  const out = chatMessagesForCanvas(chat);
  assert.deepEqual(
    out.map((m) => m.sourceId),
    ["msg-u-1", "msg-a-1", "msg-a-2"]
  );
  assert.equal(out[0].id, "cmsg-h-msg-u-1");
  assert.equal(out[0].role, "user");
  assert.equal(out[0].text, "Resuma o contrato");
});

test("mensagem sem horário recebe um horário", () => {
  const out = chatMessagesForCanvas([{ id: "a", role: "user", text: "oi" }]);
  assert.equal(typeof out[0].timestamp, "number");
});

test("mergeChatIntoCanvas copia a conversa toda para um Canvas vazio", () => {
  const { messages, added } = mergeChatIntoCanvas([], chat);
  assert.equal(added, 3);
  assert.equal(messages.length, 3);
});

test("abrir de novo não duplica o que já foi copiado", () => {
  const first = mergeChatIntoCanvas([], chat);
  const second = mergeChatIntoCanvas(first.messages, chat);
  assert.equal(second.added, 0);
  assert.equal(second.messages.length, 3);
});

test("mensagens novas do chat entram depois das que já estavam no Canvas", () => {
  const first = mergeChatIntoCanvas([], chat);
  const grown = [...chat, { id: "msg-u-3", role: "user", text: "E o aditivo?", timestamp: 4 }];
  const second = mergeChatIntoCanvas(first.messages, grown);
  assert.equal(second.added, 1);
  assert.equal(second.messages.at(-1).sourceId, "msg-u-3");
});

test("mensagens que o próprio Canvas escreveu são preservadas", () => {
  const canvasOwn = [{ id: "cmsg-u-9", role: "user", text: "Edite o título", timestamp: 9 }];
  const { messages } = mergeChatIntoCanvas(canvasOwn, chat);
  assert.equal(messages[0], canvasOwn[0]);
  assert.equal(messages.length, 4);
});
