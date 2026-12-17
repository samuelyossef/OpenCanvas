import test from "node:test";
import assert from "node:assert/strict";

import { NO_RESPONSE_TEXT } from "../config/constants.js";
import { parseCanvasReply } from "./canvasTurn.js";

test("edição: documento vai para o Canvas e a mensagem para o chat", () => {
  const r = parseCanvasReply('{"resposta":"Pronto, ajustei as colunas.","documento":"# Plano\\n\\nNovo texto"}');
  assert.deepEqual(r, { chat: "Pronto, ajustei as colunas.", document: "# Plano\n\nNovo texto" });
});

test("pergunta de esclarecimento não substitui o documento", () => {
  const r = parseCanvasReply('{"resposta":"Quais colunas você quer ajustar?","documento":null}');
  assert.deepEqual(r, { chat: "Quais colunas você quer ajustar?", document: null });
});

test("JSON dentro de bloco de código e texto em volta ainda é lido", () => {
  const r = parseCanvasReply('Segue:\n```json\n{"resposta":"ok","documento":"# T"}\n```');
  assert.equal(r.chat, "ok");
  assert.equal(r.document, "# T");
});

test("texto que não é JSON vai só para o chat e não toca no documento", () => {
  const r = parseCanvasReply("Olá! Poderia me informar quais colunas você deseja modificar?");
  assert.deepEqual(r, { chat: "Olá! Poderia me informar quais colunas você deseja modificar?", document: null });
});

test("resposta vazia ou de falha genérica não vira documento", () => {
  assert.deepEqual(parseCanvasReply(""), { chat: NO_RESPONSE_TEXT, document: null });
  assert.deepEqual(parseCanvasReply(NO_RESPONSE_TEXT), { chat: NO_RESPONSE_TEXT, document: null });
});

test("documento vazio conta como sem alteração", () => {
  assert.deepEqual(parseCanvasReply('{"resposta":"ok","documento":"  "}'), { chat: "ok", document: null });
});
