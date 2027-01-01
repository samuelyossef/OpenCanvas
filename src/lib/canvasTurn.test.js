import test from "node:test";
import assert from "node:assert/strict";

import { NO_RESPONSE_TEXT } from "../config/constants.js";
import { isBrokenCanvasReply, parseCanvasReply } from "./canvasTurn.js";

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

test("documento escrito como texto 'null' não substitui o documento", () => {
  assert.deepEqual(parseCanvasReply('{"resposta":"Certo.","documento":"null"}'), { chat: "Certo.", document: null });
  assert.deepEqual(parseCanvasReply('{"resposta":"Certo.","documento":"NULL"}'), { chat: "Certo.", document: null });
});

test("JSON malformado não aparece cru no chat e não toca no documento", () => {
  const broken = '{"resposta":"Ajustei o tom.","documento":"# Plano\n\nTexto com "aspas" soltas"}';
  const r = parseCanvasReply(broken);
  assert.equal(r.chat, "Ajustei o tom.");
  assert.equal(r.document, null);
});

test("JSON malformado sem campo resposta vira chat vazio, sem JSON cru", () => {
  assert.deepEqual(parseCanvasReply('{"documento":"# T" quebrado'), { chat: "", document: null });
});

test("JSON malformado com resposta que tem escapes é recuperado", () => {
  const r = parseCanvasReply('{"resposta":"Linha 1\\nLinha 2","documento":"# T, "x"}');
  assert.equal(r.chat, "Linha 1\nLinha 2");
  assert.equal(r.document, null);
});

test("isBrokenCanvasReply: JSON que não lê conta como quebrado; texto solto não", () => {
  assert.equal(isBrokenCanvasReply('{"resposta": "ok", "documento": "texto'), true);
  assert.equal(isBrokenCanvasReply('{"resposta": "ok", "documento": null}'), false);
  assert.equal(isBrokenCanvasReply("Claro, aqui está a explicação."), false);
  assert.equal(isBrokenCanvasReply(""), false);
});
