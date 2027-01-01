import { test } from "node:test";
import assert from "node:assert/strict";
import { CANVAS_CLARIFY_RULE, isVagueEdit } from "./canvasClarify.js";

test("a regra pede uma pergunta por vez e documento null enquanto a pergunta não for respondida", () => {
  assert.match(CANVAS_CLARIFY_RULE, /única pergunta/);
  assert.match(CANVAS_CLARIFY_RULE, /"documento": null/);
  assert.match(CANVAS_CLARIFY_RULE, /pediu para você decidir/);
});

test("isVagueEdit: pedido genérico sim; pedido com alvo ou critério não", () => {
  assert.equal(isVagueEdit("Melhore isso."), true);
  assert.equal(isVagueEdit("melhore"), true);
  assert.equal(isVagueEdit("Deixe mais claro"), true);
  assert.equal(isVagueEdit("Melhore o texto da introdução"), false);
  assert.equal(isVagueEdit("Melhore a clareza"), false);
  assert.equal(isVagueEdit("Resuma em três frases"), false);
});
